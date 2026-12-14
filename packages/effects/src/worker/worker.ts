/**
 * The effects worker: segments each camera frame and composites the result, off the page's main thread.
 * Frames come in as a stream (insertable streams) or as bitmaps the page sends on this worker's clock
 * (the fallback). Every input frame is closed, or the camera stalls.
 */
import { Downgrade, FrameGate, FrameStats, LITE_MAX_FPS, outputSize, shouldSegment, Watchdog, type Tier } from '../health';
import type { FromWorker, ToWorker, WorkerEffect } from '../protocol';
import { Compositor } from './compositor';
import { isCspError, MASK_HEIGHT, MASK_WIDTH, Segmenter, smoothMask } from './segmenter';

/** The worker scope, typed only as far as used (the webworker lib would clash with the DOM one). */
declare const self: {
  postMessage(message: FromWorker, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
};

interface Session {
  id: number;
  effect: WorkerEffect;
  compositor: Compositor;
  /** Stream mode: where frames come from and go to. */
  reader: ReadableStreamDefaultReader<VideoFrame> | null;
  writer: WritableStreamDefaultWriter<VideoFrame> | null;
  wakeInput: (() => void) | null;
  /** Canvas mode: the clock asking the page for frames. */
  clock: ReturnType<typeof setInterval> | null;
  /** When the clock last asked for a frame that hasn't come yet (0: none pending). */
  askedAt: number;
  frames: number;
  smoothed: Float32Array;
  maskBytes: Uint8Array;
  hasMask: boolean;
  gate: FrameGate;
  watchdog: Watchdog;
  stats: FrameStats;
  started: boolean;
  stopped: boolean;
}

let segmenter: Segmenter | null = null;
let tier: Tier = 'full';
let assets: Extract<ToWorker, { type: 'init' }>['assets'] | null = null;
const downgrade = new Downgrade();
const sessions = new Map<number, Session>();

const post = (msg: FromWorker, transfer: Transferable[] = []) => self.postMessage(msg, transfer);
const detail = (err: unknown) => String((err as { message?: unknown })?.message ?? err).slice(0, 300);

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  try {
    handle(msg);
  } catch (err) {
    const session = 'session' in msg ? msg.session : null;
    if (session !== null) fail(session, 'start', err);
  }
};

function handle(msg: ToWorker): void {
  switch (msg.type) {
    case 'init':
      void init(msg);
      return;
    case 'start':
      start(msg);
      return;
    case 'input': {
      const s = sessions.get(msg.session);
      if (!s) return;
      void s.reader?.cancel().catch(() => undefined);
      s.reader = msg.readable.getReader();
      s.wakeInput?.();
      return;
    }
    case 'frame': {
      const s = sessions.get(msg.session);
      if (!s || s.stopped) return msg.bitmap.close();
      s.askedAt = 0;
      const now = performance.now();
      s.watchdog.input(now);
      processFrame(s, msg.bitmap, now, () => msg.bitmap.close());
      return;
    }
    case 'update': {
      const s = sessions.get(msg.session);
      if (!s) return msg.background?.close();
      s.effect = msg.effect;
      s.compositor.setBackground(msg.background);
      return;
    }
    case 'stop':
      stop(msg.session);
      return;
    case 'fail':
      for (const id of sessions.keys()) fail(id, 'stopped', 'simulated failure');
      return;
  }
}

async function init(msg: Extract<ToWorker, { type: 'init' }>): Promise<void> {
  assets = msg.assets;
  tier = msg.tier;
  try {
    segmenter = await Segmenter.create(msg.assets, tier === 'lite' ? 'CPU' : 'GPU');
    if (segmenter.delegate === 'CPU') tier = 'lite';
    post({ type: 'ready', delegate: segmenter.delegate, tier });
  } catch (err) {
    post({ type: 'error', session: null, kind: isCspError(err) ? 'csp' : 'load', detail: detail(err) });
  }
}

function start(msg: Extract<ToWorker, { type: 'start' }>): void {
  const canvas = msg.canvas ?? new OffscreenCanvas(2, 2);
  const s: Session = {
    id: msg.session,
    effect: msg.effect,
    compositor: new Compositor(canvas, () => fail(msg.session, 'stopped', 'GPU context lost')),
    reader: msg.readable?.getReader() ?? null,
    writer: msg.writable?.getWriter() ?? null,
    wakeInput: null,
    clock: null,
    askedAt: 0,
    frames: 0,
    smoothed: new Float32Array(MASK_WIDTH * MASK_HEIGHT),
    maskBytes: new Uint8Array(MASK_WIDTH * MASK_HEIGHT),
    hasMask: false,
    gate: new FrameGate(LITE_MAX_FPS),
    watchdog: new Watchdog(),
    stats: new FrameStats(),
    started: false,
    stopped: false,
  };
  s.compositor.setBackground(msg.background);
  sessions.set(s.id, s);
  if (s.reader) void pump(s);
  else {
    // The fallback: this worker's timer isn't throttled like the page's when the tab is hidden.
    // A page with no frame to give (its video isn't playing yet) doesn't answer; ask again after a second.
    s.clock = setInterval(
      () => {
        const now = performance.now();
        if (s.askedAt && now - s.askedAt < 1000) return;
        s.askedAt = now;
        post({ type: 'tick', session: s.id });
      },
      1000 / (msg.fps ?? 30),
    );
  }
}

/** Insertable streams: read frames as they come. A camera switch replaces the reader; a stopped camera ends it. */
async function pump(s: Session): Promise<void> {
  while (!s.stopped) {
    const reader = s.reader;
    if (!reader) {
      await new Promise<void>((resolve) => (s.wakeInput = resolve));
      continue;
    }
    let result: ReadableStreamReadResult<VideoFrame>;
    try {
      result = await reader.read();
    } catch {
      result = { done: true, value: undefined };
    }
    if (s.reader !== reader || s.stopped) {
      result.value?.close();
      continue;
    }
    if (result.done) {
      // Camera off or unplugged: not an error. Wait for the next camera.
      s.reader = null;
      continue;
    }
    const frame = result.value;
    const now = performance.now();
    s.watchdog.input(now);
    if (tier === 'lite' && !s.gate.accept(frame.timestamp / 1000)) {
      frame.close();
      continue;
    }
    const out = processFrame(s, frame, now, () => frame.close(), frame.timestamp);
    if (out && s.writer) await s.writer.write(out).catch((err) => fail(s.id, 'stopped', err));
  }
}

/** Segment (every frame, or every 2nd on lite), composite, and record timing. Returns the output frame in stream mode. */
function processFrame(s: Session, frame: VideoFrame | ImageBitmap, startedAt: number, release: () => void, timestamp?: number): VideoFrame | null {
  try {
    if (!segmenter) throw new Error('segmenter not ready');
    const width = 'displayWidth' in frame ? frame.displayWidth : frame.width;
    const height = 'displayHeight' in frame ? frame.displayHeight : frame.height;
    const size = outputSize(width, height, tier);
    s.compositor.resize(size.width, size.height);
    s.compositor.upload(frame);
    if (!s.hasMask || shouldSegment(s.frames, tier)) {
      const small = s.compositor.shrink(MASK_WIDTH, MASK_HEIGHT);
      if (small) {
        smoothMask(segmenter.segment(small), s.smoothed, s.maskBytes, !s.hasMask);
        s.hasMask = true;
      }
    }
    s.frames++;
    s.compositor.render(s.maskBytes, MASK_WIDTH, MASK_HEIGHT, s.effect);
    const out = timestamp === undefined ? null : new VideoFrame(s.compositor.canvas, { timestamp });
    const now = performance.now();
    s.stats.add(now - startedAt, now);
    s.watchdog.output();
    if (!s.started) {
      s.started = true;
      post({ type: 'started', session: s.id });
    }
    return out;
  } catch (err) {
    fail(s.id, s.started ? 'stopped' : 'start', err);
    return null;
  } finally {
    release();
  }
}

function stop(id: number): void {
  const s = sessions.get(id);
  if (!s) return;
  s.stopped = true;
  sessions.delete(id);
  if (s.clock) clearInterval(s.clock);
  void s.reader?.cancel().catch(() => undefined);
  void s.writer?.close().catch(() => undefined);
  s.wakeInput?.();
  s.compositor.destroy();
}

function fail(id: number, kind: 'start' | 'stopped', err: unknown): void {
  if (!sessions.has(id)) return;
  stop(id);
  post({ type: 'error', session: id, kind, detail: detail(err) });
}

/** Once a second: stalls, stats, and dropping to the CPU at the lite tier when the GPU is too slow. */
setInterval(() => {
  const now = performance.now();
  for (const s of [...sessions.values()]) {
    if (s.watchdog.stalled(now)) {
      fail(s.id, 'stopped', 'frames stalled');
      continue;
    }
    const p95 = s.stats.percentile(0.95);
    post({ type: 'stats', session: s.id, fps: s.stats.fps(now), p50: s.stats.percentile(0.5), p95, tier });
    if (tier === 'full' && s.started && downgrade.sample(now, p95)) void toLite();
  }
}, 1000);

/** The GPU is too slow here: segment on the CPU, every 2nd frame, at most 24 fps. */
async function toLite(): Promise<void> {
  tier = 'lite';
  if (!assets || segmenter?.delegate === 'CPU') return;
  try {
    const cpu = await Segmenter.create(assets, 'CPU');
    segmenter?.close();
    segmenter = cpu;
  } catch {
    // Keep the GPU segmenter at the lite tier: slower, but still working.
  }
}
