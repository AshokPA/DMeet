import { MAX_EFFECT_IMAGE_BYTES, type ActiveVideoEffect, type VideoEffectsEngine, type VideoEffectsSupport } from '@dmeet/core';
import { VIDEO_EFFECT_BLOCKED_BY_CSP, VIDEO_EFFECT_LOAD_FAILED, VIDEO_EFFECT_NOT_SUPPORTED, VIDEO_EFFECT_START_FAILED, VIDEO_EFFECT_STOPPED } from '@dmeet/core/errors';
import { effectError } from './errors';
import type { Tier } from './health';
import { loadBackground } from './image';
import { CanvasPipeline } from './pipeline/canvas';
import { InsertablePipeline, type FramePipeline } from './pipeline/insertable';
import { Processor, toWorkerEffect } from './processor';
import type { EngineAssets, FromWorker, ToWorker } from './protocol';
import { detectSupport } from './support';

export interface VideoEffectsOptions {
  /** Where the worker, WebAssembly and model are. Default: next to this package's dist/index.js. */
  assets?: Partial<EngineAssets>;
  /** Run on a software WebGL renderer (SwiftShader). Slow: for automated tests only. */
  allowSoftwareRenderer?: boolean;
  /** Largest background image, in bytes. Default 15 MB. */
  maxImageBytes?: number;
  /** 'auto' (default): 'lite' on machines with 4 or fewer cores. */
  tier?: 'auto' | Tier;
}

/** The browser engine for `new DMeet({ videoEffects })`, plus warm-up and a test hook. */
export interface DMeetVideoEffects extends VideoEffectsEngine {
  /**
   * Loads the worker, WebAssembly and model and warms the GPU up (several seconds the first time), so
   * the first effect starts quickly. Call it while the user is on a pre-join screen. Rejects with 304xx.
   */
  prepare(): Promise<void>;
  /** Testing only: fails every running effect, as a lost GPU would. */
  simulateFailure(): void;
}

/** The first processed frame takes at most this long (the GPU warm-up is done in prepare). */
const START_TIMEOUT_MS = 20_000;
const LOAD_TIMEOUT_MS = 60_000;
/** A worker with no effect running is ended after this long, freeing its memory and GPU context. */
const IDLE_MS = 120_000;

function defaultAssets(): EngineAssets {
  // Names in variables: bundlers leave these URLs alone; apps that bundle the package pass `assets`.
  const at = (file: string) => new URL(file, import.meta.url).href;
  const [worker, loader, wasm, model] = [
    './worker.js',
    './assets/vision_wasm_module_internal.js',
    './assets/vision_wasm_module_internal.wasm',
    './assets/selfie_segmenter_landscape.tflite',
  ];
  return { worker: at(worker), wasmLoader: at(loader), wasmBinary: at(wasm), model: at(model) };
}

class Engine implements DMeetVideoEffects {
  private readonly assets: EngineAssets;
  private worker: Worker | null = null;
  private ready: Promise<Tier> | null = null;
  private support: VideoEffectsSupport | null = null;
  private readonly processors = new Map<number, Processor>();
  private readonly starting = new Map<number, { resolve: () => void; reject: (err: unknown) => void }>();
  private nextSession = 1;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly options: VideoEffectsOptions) {
    this.assets = { ...defaultAssets(), ...options.assets };
  }

  async checkSupport(): Promise<VideoEffectsSupport> {
    this.support ??= detectSupport(this.options);
    return this.support;
  }

  async prepare(): Promise<void> {
    await this.assertSupported();
    await this.boot();
  }

  async start(input: MediaStreamTrack, effect: ActiveVideoEffect): Promise<Processor> {
    await this.assertSupported();
    const tier = await this.boot();
    const background = effect.type === 'background-image' ? await this.loadImage(effect.source) : null;
    const pipeline: FramePipeline = InsertablePipeline.supported() ? new InsertablePipeline(input) : new CanvasPipeline(input);
    const session = this.nextSession++;
    const processor = new Processor(
      { post: (msg, transfer) => this.post(msg, transfer), loadImage: (source) => this.loadImage(source), release: (id) => this.release(id) },
      session,
      pipeline,
      effect,
      tier,
    );
    this.processors.set(session, processor);
    this.clearIdle();
    const { fields, transfer } = pipeline.start();
    const started = new Promise<void>((resolve, reject) => this.starting.set(session, { resolve, reject }));
    const timer = setTimeout(() => this.starting.get(session)?.reject(effectError(VIDEO_EFFECT_START_FAILED, { cause: 'no frame in time' })), START_TIMEOUT_MS);
    this.post({ type: 'start', session, effect: toWorkerEffect(effect), background, ...fields }, background ? [background, ...transfer] : transfer);
    try {
      await started;
      return processor;
    } catch (err) {
      processor.stop();
      throw err;
    } finally {
      clearTimeout(timer);
      this.starting.delete(session);
    }
  }

  simulateFailure(): void {
    this.post({ type: 'fail' });
  }

  private async assertSupported(): Promise<void> {
    const support = await this.checkSupport();
    if (support.supported) return;
    throw support.reason === 'blocked-by-csp'
      ? effectError(VIDEO_EFFECT_BLOCKED_BY_CSP)
      : effectError(VIDEO_EFFECT_NOT_SUPPORTED, { params: { reason: support.reason ?? 'unknown' } });
  }

  private loadImage(source: string | ArrayBuffer): Promise<ImageBitmap> {
    return loadBackground(source, this.options.maxImageBytes ?? MAX_EFFECT_IMAGE_BYTES);
  }

  /** Starts the worker once and waits until the model is loaded and warm. A failed start is retried next time. */
  private boot(): Promise<Tier> {
    this.ready ??= new Promise<Tier>((resolve, reject) => {
      let blockedByCsp = false;
      const onViolation = (e: SecurityPolicyViolationEvent) => {
        if (/worker-src|script-src/.test(e.effectiveDirective) || e.blockedURI === 'wasm-eval') blockedByCsp = true;
      };
      globalThis.addEventListener?.('securitypolicyviolation', onViolation as EventListener);
      const done = (err?: unknown, tier?: Tier) => {
        clearTimeout(timer);
        globalThis.removeEventListener?.('securitypolicyviolation', onViolation as EventListener);
        if (err) {
          this.shutdown();
          reject(err);
        } else resolve(tier!);
      };
      const timer = setTimeout(() => done(effectError(VIDEO_EFFECT_LOAD_FAILED, { cause: 'timed out' })), LOAD_TIMEOUT_MS);
      let worker: Worker;
      try {
        worker = new Worker(this.assets.worker, { type: 'module', name: 'dmeet-effects' });
      } catch (err) {
        return done(effectError(blockedByCsp ? VIDEO_EFFECT_BLOCKED_BY_CSP : VIDEO_EFFECT_LOAD_FAILED, { cause: err }));
      }
      this.worker = worker;
      worker.onerror = (e) => {
        e.preventDefault();
        const err = effectError(blockedByCsp ? VIDEO_EFFECT_BLOCKED_BY_CSP : VIDEO_EFFECT_LOAD_FAILED, { cause: e.message });
        if (this.worker === worker) this.failAll(effectError(VIDEO_EFFECT_STOPPED, { cause: e.message }));
        done(err);
      };
      worker.onmessage = (e: MessageEvent<FromWorker>) => {
        const msg = e.data;
        if (msg.type === 'ready') return done(undefined, msg.tier);
        if (msg.type === 'error' && msg.session === null)
          return done(effectError(msg.kind === 'csp' ? VIDEO_EFFECT_BLOCKED_BY_CSP : VIDEO_EFFECT_LOAD_FAILED, { cause: msg.detail }));
        this.onMessage(msg);
      };
      const { worker: _worker, ...files } = this.assets;
      worker.postMessage({ type: 'init', assets: files, tier: this.support?.tier ?? 'full' } satisfies ToWorker);
    });
    return this.ready;
  }

  private onMessage(msg: FromWorker): void {
    if (msg.type === 'ready' || msg.session === null) return;
    const processor = this.processors.get(msg.session);
    switch (msg.type) {
      case 'started':
        this.starting.get(msg.session)?.resolve();
        return;
      case 'tick':
        processor?._tick();
        return;
      case 'stats':
        processor?._stats(msg.fps, msg.p50, msg.p95, msg.tier);
        return;
      case 'error': {
        const starting = this.starting.get(msg.session);
        if (starting) return starting.reject(effectError(VIDEO_EFFECT_START_FAILED, { cause: msg.detail }));
        processor?._fail(effectError(VIDEO_EFFECT_STOPPED, { cause: msg.detail }));
        return;
      }
    }
  }

  private post(msg: ToWorker, transfer: Transferable[] = []): void {
    this.worker?.postMessage(msg, transfer);
  }

  private release(session: number): void {
    this.processors.delete(session);
    if (this.processors.size || this.idleTimer) return;
    this.idleTimer = setTimeout(() => this.shutdown(), IDLE_MS);
  }

  private clearIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private failAll(err: ReturnType<typeof effectError>): void {
    for (const processor of [...this.processors.values()]) processor._fail(err);
    for (const { reject } of this.starting.values()) reject(err);
  }

  /** Ends the worker; the next effect starts a new one. */
  private shutdown(): void {
    this.clearIdle();
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
  }
}

/**
 * The browser engine for background blur and image backgrounds. Pass it to the SDK:
 * `new DMeet({ serverUrl, videoEffects: createVideoEffects() })`, or load it on first use with
 * `videoEffects: () => import('@dmeet/effects').then((m) => m.createVideoEffects())`.
 */
export function createVideoEffects(options: VideoEffectsOptions = {}): DMeetVideoEffects {
  return new Engine(options);
}
