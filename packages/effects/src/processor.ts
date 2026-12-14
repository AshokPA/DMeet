import type { ActiveVideoEffect, DMeetError, VideoEffectProcessor } from '@dmeet/core';
import type { Tier } from './health';
import type { FramePipeline } from './pipeline/insertable';
import type { ToWorker, WorkerEffect } from './protocol';

/** What a processor needs from its engine. */
export interface ProcessorHost {
  post(msg: ToWorker, transfer?: Transferable[]): void;
  /** A background picture as a bitmap for the worker. Rejects with 30404/30405. */
  loadImage(source: string | ArrayBuffer): Promise<ImageBitmap>;
  release(session: number): void;
}

/** The effect as the worker takes it (an image goes separately, as a bitmap). */
export function toWorkerEffect(effect: ActiveVideoEffect): WorkerEffect {
  return effect.type === 'background-blur' ? { kind: 'blur', strength: effect.strength ?? 1 } : { kind: 'image' };
}

/** Whether going from one effect to the next needs a new background picture (a blur strength change doesn't). */
export function needsNewImage(previous: ActiveVideoEffect, next: ActiveVideoEffect): boolean {
  return next.type === 'background-image' && (previous.type !== 'background-image' || previous.source !== next.source);
}

/** One running effect: a session in the engine's worker, fed by a frame pipeline. */
export class Processor implements VideoEffectProcessor {
  private readonly listeners = new Set<(err: unknown) => void>();
  /** Also the median (processingMsP50), beyond what the SDK's interface asks for. */
  private latest = { fps: 0, processingMsP50: 0, processingMsP95: 0, tier: 'full' as Tier };
  private stopped = false;

  constructor(
    private readonly host: ProcessorHost,
    readonly session: number,
    private readonly pipeline: FramePipeline,
    private effect: ActiveVideoEffect,
    tier: Tier,
  ) {
    this.latest.tier = tier;
  }

  get output(): MediaStreamTrack {
    return this.pipeline.output;
  }

  async setInput(track: MediaStreamTrack): Promise<void> {
    if (this.stopped) return;
    this.pipeline.setInput(track, this.session, (msg, transfer) => this.host.post(msg, transfer));
  }

  async update(effect: ActiveVideoEffect): Promise<void> {
    if (this.stopped) return;
    const previous = this.effect;
    // A blur change, or the same picture again, needs no new image: no restart either way.
    const background = needsNewImage(previous, effect) && effect.type === 'background-image' ? await this.host.loadImage(effect.source) : null;
    if (this.stopped) return background?.close();
    this.effect = effect;
    this.host.post({ type: 'update', session: this.session, effect: toWorkerEffect(effect), background }, background ? [background] : []);
  }

  onError(listener: (err: unknown) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  stats() {
    return { ...this.latest };
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.host.post({ type: 'stop', session: this.session });
    this.pipeline.stop();
    this.host.release(this.session);
  }

  /** @internal The worker asks the fallback pipeline for a frame. */
  _tick(): void {
    this.pipeline.tick?.(this.session, (msg, transfer) => this.host.post(msg, transfer));
  }

  /** @internal */
  _stats(fps: number, p50: number, p95: number, tier: Tier): void {
    this.latest = { fps, processingMsP50: p50, processingMsP95: p95, tier };
  }

  /** @internal The effect failed while running: the session is already gone in the worker. */
  _fail(err: DMeetError): void {
    if (this.stopped) return;
    this.stopped = true;
    this.pipeline.stop();
    this.host.release(this.session);
    for (const listener of [...this.listeners]) listener(err);
  }
}
