import * as E from '../error-ids.js';
import { DMeetError, fail, type SdkErrorDef } from '../errors.js';
import type { Logger } from '../logger.js';

/** What to do with your camera's background. */
export type VideoEffect =
  | { type: 'none' }
  /** `strength` 0 to 1, default 1 (the strongest blur). The DMeet app uses 0.5 ("soft") and 1 ("full"). */
  | { type: 'background-blur'; strength?: number }
  /** `source`: an http(s), blob: or data: URL, or the image bytes. JPEG, PNG or WebP, at most 15 MB. */
  | { type: 'background-image'; source: string | ArrayBuffer };

/** An effect that does something (not `none`). */
export type ActiveVideoEffect = Exclude<VideoEffect, { type: 'none' }>;

/** Why effects can't run here. 'no-engine': no engine was passed to `new DMeet()`, or it couldn't be loaded. */
export type VideoEffectsUnsupportedReason = 'no-webgl2' | 'software-renderer' | 'no-worker' | 'no-wasm' | 'blocked-by-csp' | 'mobile-browser' | 'no-engine';

export interface VideoEffectsSupport {
  supported: boolean;
  reason?: VideoEffectsUnsupportedReason;
  /** 'lite' on weaker machines: segments every 2nd frame, at most 24 fps. */
  tier?: 'full' | 'lite';
}

/**
 * The engine that runs effects. Implemented by `@dmeet/effects` (browsers) or a future React Native module,
 * and passed to `new DMeet({ videoEffects })`. Uses no DOM types beyond MediaStreamTrack.
 */
export interface VideoEffectsEngine {
  checkSupport(): Promise<VideoEffectsSupport>;
  /** Resolves once the first processed frame is ready. Never resolves with the input track. */
  start(input: MediaStreamTrack, effect: ActiveVideoEffect): Promise<VideoEffectProcessor>;
}

/** One running effect on one camera. */
export interface VideoEffectProcessor {
  /** Stable for the processor's lifetime: camera switches swap the input, not the output. */
  readonly output: MediaStreamTrack;
  setInput(track: MediaStreamTrack): Promise<void>;
  update(effect: ActiveVideoEffect): Promise<void>;
  /** Runtime failure (GPU context lost, stalled frames). The SDK fails closed: the camera goes off. */
  onError(listener: (err: unknown) => void): () => void;
  stats(): { fps: number; processingMsP95: number; tier: 'full' | 'lite' };
  stop(): void;
}

/** An engine, or a function that loads one on first use (for example `() => import('@dmeet/effects').then(...)`). */
export type VideoEffectsOption = VideoEffectsEngine | (() => Promise<VideoEffectsEngine>);

export const NO_EFFECT: VideoEffect = Object.freeze({ type: 'none' });
/** Zoom's upload cap; the engine checks again. */
export const MAX_EFFECT_IMAGE_BYTES = 15 * 1024 * 1024;

/** Checks an effect from the app. Throws 91010 (with `field`) or 30405. Returns a copy the app can't change later. */
export function validateVideoEffect(effect: unknown): VideoEffect {
  const e = (effect ?? {}) as { type?: unknown; strength?: unknown; source?: unknown };
  const invalid = (field: string) => fail(E.VIDEO_EFFECT_INVALID, { params: { field } });
  switch (e.type) {
    case 'none':
      return NO_EFFECT;
    case 'background-blur': {
      if (e.strength === undefined) return { type: 'background-blur' };
      if (typeof e.strength !== 'number' || !Number.isFinite(e.strength) || e.strength < 0 || e.strength > 1) throw invalid('strength');
      return { type: 'background-blur', strength: e.strength };
    }
    case 'background-image': {
      if (typeof e.source === 'string') {
        if (!e.source.trim()) throw invalid('source');
        return { type: 'background-image', source: e.source };
      }
      if (e.source instanceof ArrayBuffer) {
        if (e.source.byteLength === 0) throw invalid('source');
        if (e.source.byteLength > MAX_EFFECT_IMAGE_BYTES) throw fail(E.VIDEO_EFFECT_IMAGE_TOO_LARGE, { params: { maxMb: 15 } });
        return { type: 'background-image', source: e.source };
      }
      throw invalid('source');
    }
    default:
      throw invalid('type');
  }
}

/** Two effects that look the same (so changing from one to the other does nothing). */
export function sameVideoEffect(a: VideoEffect, b: VideoEffect): boolean {
  if (a.type !== b.type) return false;
  if (a.type === 'background-blur' && b.type === 'background-blur') return (a.strength ?? 1) === (b.strength ?? 1);
  if (a.type === 'background-image' && b.type === 'background-image') return a.source === b.source;
  return true;
}

/** Keeps a 304xx/9100x error from the engine as it is; anything else becomes `fallback`, with the original as `cause`. */
export function toVideoEffectError(err: unknown, fallback: SdkErrorDef): DMeetError {
  if (err instanceof DMeetError) {
    const id = err.errorId ?? 0;
    if (Math.floor(id / 100) === 304 || id === E.VIDEO_EFFECTS_NOT_CONFIGURED.id || id === E.VIDEO_EFFECT_INVALID.id) return err;
  }
  return fail(fallback, { cause: err });
}

/**
 * The camera's background effect inside a meeting: which effect is asked for, the one processor that
 * runs it, and a queue so changes never overlap. The Meeting decides what to send; this class only says
 * which track that is (`outgoing`) and keeps the processor in step with the camera. It never hands out the
 * raw camera while an effect is asked for: without a processor, `outgoing` is null.
 */
export class CameraEffects {
  effect: VideoEffect = NO_EFFECT;
  private processor: VideoEffectProcessor | null = null;
  private input: MediaStreamTrack | null = null;
  private applied: VideoEffect = NO_EFFECT;
  private offError: (() => void) | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly loadEngine: (() => Promise<VideoEffectsEngine>) | null,
    private readonly log: Logger,
    /** A running processor failed. Called once per processor; the caller stops it with `stopProcessor()`. */
    private readonly onRuntimeError: (err: DMeetError) => void,
  ) {}

  /** True when an engine was passed to `new DMeet()`. */
  get configured(): boolean {
    return this.loadEngine !== null;
  }

  get active(): boolean {
    return this.effect.type !== 'none';
  }

  /** Runs camera and effect changes one at a time, in call order. */
  run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** The track to send and show for this camera track: the processor's output while an effect is on. */
  outgoing(raw: MediaStreamTrack | null): MediaStreamTrack | null {
    if (!raw) return null;
    if (!this.active) return raw;
    return this.processor && this.input === raw ? this.processor.output : null;
  }

  /**
   * Makes the processor match the effect for this camera track: start it, give it the new track, or
   * update its settings. With no effect, stops it. On failure the processor is stopped and a 304xx
   * DMeetError is thrown; the caller turns the camera off.
   */
  async attach(raw: MediaStreamTrack): Promise<void> {
    const effect = this.effect;
    if (effect.type === 'none') return this.stopProcessor();
    try {
      if (!this.processor) {
        const engine = await this.engine();
        const processor = await engine.start(raw, effect);
        this.processor = processor;
        this.applied = effect;
        this.offError = processor.onError((err) => {
          if (this.processor !== processor) return;
          // Once per processor. The Meeting stops sending first, then stops this processor (in its queue).
          this.offError?.();
          this.offError = null;
          this.onRuntimeError(toVideoEffectError(err, E.VIDEO_EFFECT_STOPPED));
        });
      } else {
        if (this.input !== raw) await this.processor.setInput(raw);
        if (!sameVideoEffect(this.applied, effect)) await this.processor.update(effect);
        this.applied = effect;
      }
      this.input = raw;
    } catch (err) {
      this.stopProcessor();
      throw toVideoEffectError(err, E.VIDEO_EFFECT_START_FAILED);
    }
  }

  /** The camera stopped: the processor stays warm with no input, so turning the camera on is quick. */
  detach(): void {
    this.input = null;
  }

  /** Sets the effect asked for. Returns the previous one, or null when nothing changed. */
  set(effect: VideoEffect): VideoEffect | null {
    if (sameVideoEffect(this.effect, effect)) return null;
    const previous = this.effect;
    this.effect = effect;
    return previous;
  }

  stopProcessor(): void {
    const processor = this.processor;
    this.offError?.();
    this.offError = null;
    this.processor = null;
    this.input = null;
    this.applied = NO_EFFECT;
    if (!processor) return;
    try {
      processor.stop();
    } catch (err) {
      this.log.warn('stopping the background effect failed', err);
    }
  }

  private engine(): Promise<VideoEffectsEngine> {
    if (!this.loadEngine) return Promise.reject(fail(E.VIDEO_EFFECTS_NOT_CONFIGURED));
    return this.loadEngine();
  }
}
