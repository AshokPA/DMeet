import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DMeet, type DMeetOptions } from '../src/dmeet.js';
import { DMeetError } from '../src/errors.js';
import type { Meeting } from '../src/meeting.js';
import type { ActiveVideoEffect, VideoEffect, VideoEffectProcessor, VideoEffectsEngine } from '../src/media/video-effects.js';
import type { JoinedResult, ParticipantInfo } from '../src/protocol.js';

// ---------------------------------------------------------------- fakes: server, camera, WebRTC and an effects engine

/** What happened, in order: what the publisher sends, requests, and what the engine and processors did. */
let timeline: string[] = [];
let mediaKept = true;
let sockets: FakeSocket[] = [];

class FakeSocket {
  readyState = 0;
  onopen?: () => void;
  onmessage?: (ev: { data: string }) => void;
  onerror?: () => void;
  onclose?: (ev: { code: number; reason: string }) => void;
  constructor() {
    sockets.push(this);
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.();
    });
  }
  send(text: string) {
    const msg = JSON.parse(text) as { id: number; method: string; params: Record<string, unknown> };
    if (msg.method === 'set-media-state') timeline.push(`request set-media-state ${JSON.stringify(msg.params)}`);
    const result = msg.method === 'join' ? joined() : msg.method === 'publish' ? { sdp: 'answer' } : {};
    setTimeout(() => this.onmessage?.({ data: JSON.stringify({ type: 'response', id: msg.id, ok: true, result }) }));
  }
  close(code = 1000, reason = '') {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

class FakeTrack {
  enabled = true;
  stopped = false;
  readyState = 'live';
  constructor(
    readonly kind: 'audio' | 'video',
    readonly label: string,
  ) {}
  stop() {
    this.stopped = true;
    this.readyState = 'ended';
  }
  addEventListener() {}
}

const name = (t: unknown) => (t && typeof t === 'object' ? (t as FakeTrack).label : t === null ? 'null' : String(t));

class FakePeerConnection {
  connectionState = 'new';
  localDescription: { type: string; sdp: string } | null = null;
  onicecandidate: unknown = null;
  onconnectionstatechange: unknown = null;
  addTransceiver(trackOrKind: FakeTrack | string) {
    const kind = typeof trackOrKind === 'string' ? trackOrKind : trackOrKind.kind;
    if (kind === 'video') timeline.push(`publish ${typeof trackOrKind === 'string' ? 'nothing' : trackOrKind.label}`);
    return {
      mid: kind === 'video' ? '1' : '0',
      direction: 'sendonly',
      sender: { replaceTrack: async (t: FakeTrack | null) => void (kind === 'video' && timeline.push(`send ${name(t)}`)) },
      stop() {},
    };
  }
  async createOffer() {
    return { type: 'offer', sdp: 'offer' };
  }
  async setLocalDescription(d: { type: string; sdp: string }) {
    this.localDescription = d;
  }
  async setRemoteDescription() {}
  async createAnswer() {
    return { type: 'answer', sdp: 'answer' };
  }
  getTransceivers() {
    return [];
  }
  async getStats() {
    return new Map();
  }
  close() {}
}

let cameras = 0;
let cameraTracks: FakeTrack[] = [];
const mediaDevices = {
  getUserMedia: async (c: { audio?: unknown; video?: unknown }) => {
    const video = c.video ? [new FakeTrack('video', `camera-${++cameras}`)] : [];
    cameraTracks.push(...video);
    return { getAudioTracks: () => (c.audio ? [new FakeTrack('audio', 'mic')] : []), getVideoTracks: () => video };
  },
};

class FakeProcessor implements VideoEffectProcessor {
  readonly output = new FakeTrack('video', 'effect-out') as unknown as MediaStreamTrack;
  stopped = false;
  private listeners = new Set<(err: unknown) => void>();
  failUpdate = false;
  async setInput(track: MediaStreamTrack) {
    timeline.push(`setInput ${name(track)}`);
  }
  async update(effect: ActiveVideoEffect) {
    timeline.push(`update ${effect.type}`);
    if (this.failUpdate) throw new Error('gpu');
  }
  onError(listener: (err: unknown) => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }
  stats() {
    return { fps: 30, processingMsP95: 10, tier: 'full' as const };
  }
  stop() {
    timeline.push('processor stop');
    this.stopped = true;
  }
  /** The engine reports a runtime failure (GPU context lost). */
  crash() {
    for (const l of [...this.listeners]) l(new Error('context lost'));
  }
}

class FakeEngine implements VideoEffectsEngine {
  processors: FakeProcessor[] = [];
  failStart: unknown = null;
  async checkSupport() {
    return { supported: true, tier: 'full' as const };
  }
  async start(input: MediaStreamTrack, effect: ActiveVideoEffect) {
    timeline.push(`engine start ${name(input)} ${effect.type}`);
    if (this.failStart) throw this.failStart;
    const p = new FakeProcessor();
    this.processors.push(p);
    return p;
  }
}

const me: ParticipantInfo = {
  id: 'me',
  displayName: 'Me',
  role: 'participant',
  joinedAt: 0,
  micMuted: true,
  cameraOff: false,
  screenSharing: false,
  handRaised: false,
  reconnecting: false,
  streams: [],
};
const joined = (): JoinedResult => ({
  status: 'joined',
  self: me,
  meeting: { id: 'room', title: 'Room', locked: false, waitingRoomEnabled: false, startedAt: 0 },
  participants: [],
  messages: [],
  waiting: [],
  resumeToken: 'resume',
  iceServers: [],
  mediaKept,
});

function setup(engine: FakeEngine | null = new FakeEngine(), extra: Partial<DMeetOptions> = {}) {
  timeline = [];
  sockets = [];
  cameraTracks = [];
  cameras = 0;
  mediaKept = true;
  const dmeet = new DMeet({
    serverUrl: 'ws://test',
    logLevel: 'silent',
    telemetry: false,
    webrtc: {
      WebSocket: FakeSocket as unknown as typeof WebSocket,
      RTCPeerConnection: FakePeerConnection as unknown as typeof RTCPeerConnection,
      MediaStream: class {} as unknown as typeof MediaStream,
      mediaDevices: mediaDevices as unknown as MediaDevices,
    },
    ...(engine ? { videoEffects: engine } : {}),
    ...extra,
  });
  return { dmeet, meeting: dmeet.meeting('room'), engine };
}

const BLUR: VideoEffect = { type: 'background-blur', strength: 1 };
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const rejectsWith = (p: Promise<unknown>, errorId: number) => assert.rejects(p, (err: unknown) => err instanceof DMeetError && err.errorId === errorId);
const label = (t: MediaStreamTrack | null | undefined) => (t as unknown as FakeTrack | null)?.label ?? null;
async function join(meeting: Meeting, effect?: VideoEffect) {
  await meeting.join({ displayName: 'Me', audio: false, ...(effect ? { videoEffect: effect } : {}) });
}

// ---------------------------------------------------------------- tests

describe('background effects: join', () => {
  it('publishes the processed track, never the raw camera', async () => {
    const { meeting } = setup();
    await join(meeting, BLUR);
    assert.deepEqual(timeline.slice(0, 2), ['engine start camera-1 background-blur', 'publish effect-out']);
    assert.ok(!timeline.includes('publish camera-1'));
    assert.equal(label(meeting.local!.videoTrack), 'effect-out', 'the self-view shows the effect too');
    assert.equal(meeting.videoEffect.type, 'background-blur');
    await meeting.leave();
  });

  it('joins with the camera off when the effect fails to start, and says why', async () => {
    const { meeting, engine } = setup();
    engine!.failStart = new Error('no gpu');
    const errors: DMeetError[] = [];
    const changes: string[] = [];
    meeting.on('videoEffectError', (e) => errors.push(e));
    meeting.on('videoEffectChanged', ({ effect, previous }) => changes.push(`${previous.type}→${effect.type}`));
    await join(meeting, BLUR);
    assert.equal(meeting.state, 'joined', 'the join goes on');
    assert.ok(timeline.includes('publish nothing'), 'the publisher gets no camera');
    assert.equal(cameraTracks[0]!.stopped, true, 'the raw camera is released');
    assert.equal(meeting.isCameraEnabled, false);
    assert.equal(meeting.videoEffect.type, 'none');
    assert.deepEqual(
      errors.map((e) => e.errorId),
      [30406],
    );
    assert.deepEqual(changes, ['none→background-blur', 'background-blur→none']);
    await meeting.leave();
  });

  it('keeps an effect set before join and applies it at join', async () => {
    const { meeting } = setup();
    await meeting.setVideoEffect(BLUR);
    assert.equal(meeting.videoEffect.type, 'background-blur');
    assert.equal(timeline.length, 0, 'nothing starts without a camera');
    await join(meeting);
    assert.deepEqual(timeline.slice(0, 2), ['engine start camera-1 background-blur', 'publish effect-out']);
    await meeting.leave();
  });

  it('refuses an effect at join without an engine, before connecting', async () => {
    const { meeting } = setup(null);
    await rejectsWith(join(meeting, BLUR), 91009);
    assert.equal(meeting.state, 'idle');
    assert.equal(sockets.length, 0);
  });
});

describe('background effects: changes during the meeting', () => {
  it('raw → effect swaps to the output without renegotiating', async () => {
    const { meeting } = setup();
    await join(meeting);
    timeline = [];
    await meeting.setVideoEffect(BLUR);
    assert.deepEqual(timeline, ['engine start camera-1 background-blur', 'send effect-out']);
    await meeting.leave();
  });

  it('raw → effect failure stops sending before telling the server, and rejects', async () => {
    const { meeting, engine } = setup();
    await join(meeting);
    timeline = [];
    engine!.failStart = new Error('shader');
    const errors: number[] = [];
    meeting.on('videoEffectError', (e) => errors.push(e.errorId!));
    await rejectsWith(meeting.setVideoEffect(BLUR), 30406);
    assert.deepEqual(timeline, ['engine start camera-1 background-blur', 'send null', 'request set-media-state {"cameraOff":true}']);
    assert.equal(meeting.videoEffect.type, 'none');
    assert.equal(meeting.isCameraEnabled, false);
    assert.equal(meeting.local!.cameraOff, true);
    assert.deepEqual(errors, [30406]);
    await meeting.leave();
  });

  it('effect → effect updates the running processor', async () => {
    const { meeting, engine } = setup();
    await join(meeting, BLUR);
    timeline = [];
    await meeting.setVideoEffect({ type: 'background-blur', strength: 0.5 });
    await meeting.setVideoEffect({ type: 'background-image', source: 'https://example.test/bg.jpg' });
    assert.deepEqual(timeline, ['update background-blur', 'update background-image']);
    assert.equal(engine!.processors.length, 1);
    await meeting.leave();
  });

  it('a failed update fails closed', async () => {
    const { meeting, engine } = setup();
    await join(meeting, BLUR);
    engine!.processors[0]!.failUpdate = true;
    timeline = [];
    await rejectsWith(meeting.setVideoEffect({ type: 'background-blur', strength: 0.5 }), 30406);
    assert.deepEqual(timeline.slice(0, 3), ['update background-blur', 'processor stop', 'send null']);
    assert.equal(meeting.videoEffect.type, 'none');
    await meeting.leave();
  });

  it('none sends the raw camera first, then stops the processor', async () => {
    const { meeting, engine } = setup();
    await join(meeting, BLUR);
    timeline = [];
    await meeting.setVideoEffect({ type: 'none' });
    assert.deepEqual(timeline, ['send camera-1', 'processor stop']);
    assert.equal(engine!.processors[0]!.stopped, true);
    assert.equal(label(meeting.local!.videoTrack), 'camera-1');
    await meeting.leave();
  });

  it('coalesces quick calls: the last one wins', async () => {
    const { meeting, engine } = setup();
    await join(meeting);
    timeline = [];
    await Promise.all([
      meeting.setVideoEffect({ type: 'background-blur', strength: 0.2 }),
      meeting.setVideoEffect({ type: 'background-blur', strength: 0.4 }),
      meeting.setVideoEffect({ type: 'background-image', source: 'https://example.test/bg.jpg' }),
    ]);
    assert.deepEqual(timeline, ['engine start camera-1 background-image', 'send effect-out']);
    assert.equal(engine!.processors.length, 1);
    assert.equal(meeting.videoEffect.type, 'background-image');
    await meeting.leave();
  });
});

describe('background effects: the camera', () => {
  it('switching or flipping the camera gives the processor the new camera, with no track swap', async () => {
    const { meeting } = setup();
    await join(meeting, BLUR);
    timeline = [];
    await meeting.switchCamera('cam-2');
    await meeting.flipCamera();
    assert.deepEqual(timeline, ['setInput camera-2', 'setInput camera-3']);
    assert.equal(cameraTracks[0]!.stopped && cameraTracks[1]!.stopped, true, 'old cameras are released');
    await meeting.leave();
  });

  it('camera off then on brings the effect back, and never sends the raw camera', async () => {
    const { meeting, engine } = setup();
    await join(meeting, BLUR);
    timeline = [];
    await meeting.setCameraEnabled(false);
    assert.deepEqual(timeline, ['send null', 'request set-media-state {"cameraOff":true}']);
    assert.equal(engine!.processors[0]!.stopped, false, 'the processor stays warm');
    timeline = [];
    await meeting.setCameraEnabled(true);
    assert.deepEqual(timeline, ['setInput camera-2', 'send effect-out', 'request set-media-state {"cameraOff":false}']);
    assert.equal(meeting.videoEffect.type, 'background-blur');
    await meeting.leave();
  });

  it('a runtime failure stops sending first, then turns the camera off', async () => {
    const { meeting, engine } = setup();
    await join(meeting, BLUR);
    timeline = [];
    const errors: number[] = [];
    meeting.on('videoEffectError', (e) => errors.push(e.errorId!));
    engine!.processors[0]!.crash();
    await tick(10);
    assert.equal(timeline[0], 'send null', 'stopped sending before anything else');
    assert.ok(timeline.indexOf('processor stop') > 0);
    assert.ok(timeline.includes('request set-media-state {"cameraOff":true}'));
    assert.equal(meeting.isCameraEnabled, false);
    assert.equal(meeting.videoEffect.type, 'none');
    assert.deepEqual(errors, [30407]);
    await meeting.leave();
  });

  it('a reconnect with a new publisher sends the processed track', async () => {
    const { meeting } = setup();
    await join(meeting, BLUR);
    mediaKept = false;
    timeline = [];
    sockets.at(-1)!.close(1006);
    await tick(800);
    assert.equal(meeting.state, 'joined');
    assert.ok(timeline.includes('publish effect-out'));
    assert.ok(!timeline.some((l) => l.includes('camera-1') && l.startsWith('publish')));
    await meeting.leave();
  });

  it('leaving stops the processor', async () => {
    const { meeting, engine } = setup();
    await join(meeting, BLUR);
    await meeting.leave();
    assert.equal(engine!.processors[0]!.stopped, true);
  });
});

describe('background effects: checks', () => {
  it('rejects after the meeting ended', async () => {
    const { meeting } = setup();
    await join(meeting);
    await meeting.leave();
    await rejectsWith(meeting.setVideoEffect(BLUR), 91006);
  });

  it('without an engine: none resolves, an effect rejects', async () => {
    const { meeting } = setup(null);
    await meeting.setVideoEffect({ type: 'none' });
    await rejectsWith(meeting.setVideoEffect(BLUR), 91009);
  });

  it('checks the type, strength and source', async () => {
    const { meeting } = setup();
    const field = (effect: unknown, f: string) =>
      assert.rejects(meeting.setVideoEffect(effect as VideoEffect), (err: unknown) => err instanceof DMeetError && err.errorId === 91010 && err.params?.field === f);
    await field({ type: 'background-blur', strength: 1.5 }, 'strength');
    await field({ type: 'background-blur', strength: Number.NaN }, 'strength');
    await field({ type: 'sepia' }, 'type');
    await field({ type: 'background-image' }, 'source');
    await field({ type: 'background-image', source: ' ' }, 'source');
    await rejectsWith(meeting.setVideoEffect({ type: 'background-image', source: new ArrayBuffer(15 * 1024 * 1024 + 1) }), 30405);
  });

  it('checkVideoEffectsSupport never rejects', async () => {
    assert.deepEqual(await setup(null).dmeet.checkVideoEffectsSupport(), { supported: false, reason: 'no-engine' });
    assert.deepEqual(await setup().dmeet.checkVideoEffectsSupport(), { supported: true, tier: 'full' });
    const broken = setup(null, { videoEffects: () => Promise.reject(new Error('offline')) });
    assert.deepEqual(await broken.dmeet.checkVideoEffectsSupport(), { supported: false, reason: 'no-engine' });
  });

  it('a lazy engine that fails to load fails closed with 30403, and is tried again next time', async () => {
    let loads = 0;
    const engine = new FakeEngine();
    const { meeting } = setup(null, { videoEffects: () => (++loads === 1 ? Promise.reject(new Error('offline')) : Promise.resolve(engine)) });
    await join(meeting);
    await rejectsWith(meeting.setVideoEffect(BLUR), 30403);
    await meeting.setCameraEnabled(true);
    await meeting.setVideoEffect(BLUR);
    assert.equal(loads, 2);
    assert.equal(label(meeting.local!.videoTrack), 'effect-out');
    await meeting.leave();
  });
});
