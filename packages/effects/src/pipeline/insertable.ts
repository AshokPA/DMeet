import type { ToWorker } from '../protocol';

/** Chrome's insertable streams for MediaStreamTrack (not in TypeScript's DOM types yet). */
declare class MediaStreamTrackProcessor {
  constructor(init: { track: MediaStreamTrack; maxBufferSize?: number });
  readonly readable: ReadableStream<VideoFrame>;
}
declare class MediaStreamTrackGenerator extends MediaStreamTrack {
  constructor(init: { kind: 'video' });
  readonly writable: WritableStream<VideoFrame>;
}

type Post = (msg: ToWorker, transfer: Transferable[]) => void;
type StartFields = Pick<Extract<ToWorker, { type: 'start' }>, 'readable' | 'writable' | 'canvas' | 'fps'>;

/** How frames get to the worker and back, and which track carries the result. */
export interface FramePipeline {
  readonly output: MediaStreamTrack;
  /** Fields for the worker's 'start' message, with what to transfer. */
  start(): { fields: StartFields; transfer: Transferable[] };
  setInput(track: MediaStreamTrack, session: number, post: Post): void;
  /** Fallback only: the worker's clock asks for the next frame. */
  tick?(session: number, post: Post): void;
  stop(): void;
}

/**
 * Insertable streams (Chrome and Edge): the camera's frames stream into the worker and the results
 * stream out into a generated track. Frames drive the loop, so a hidden tab isn't throttled. The page
 * keeps the track, processor and generator referenced while they run (an unreferenced one can be
 * garbage-collected and stop producing frames).
 */
export class InsertablePipeline implements FramePipeline {
  static supported(): boolean {
    return 'MediaStreamTrackProcessor' in globalThis && 'MediaStreamTrackGenerator' in globalThis;
  }

  /** Held so the camera track stays referenced while it feeds the worker. */
  input: MediaStreamTrack;
  private processor: MediaStreamTrackProcessor;
  private readonly generator: MediaStreamTrackGenerator;

  constructor(input: MediaStreamTrack) {
    this.input = input;
    this.processor = new MediaStreamTrackProcessor({ track: input, maxBufferSize: 2 });
    this.generator = new MediaStreamTrackGenerator({ kind: 'video' });
  }

  get output(): MediaStreamTrack {
    return this.generator;
  }

  start() {
    const { readable } = this.processor;
    const { writable } = this.generator;
    return { fields: { readable, writable }, transfer: [readable, writable] as Transferable[] };
  }

  setInput(track: MediaStreamTrack, session: number, post: Post): void {
    this.input = track;
    this.processor = new MediaStreamTrackProcessor({ track, maxBufferSize: 2 });
    const { readable } = this.processor;
    post({ type: 'input', session, readable }, [readable]);
  }

  stop(): void {
    this.generator.stop();
  }
}
