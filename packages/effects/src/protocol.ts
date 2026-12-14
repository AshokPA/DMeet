/** Messages between the page and the effects worker. */
import type { Tier } from './health';

/** Where the worker finds its files. */
export interface EngineAssets {
  /** The worker script (dist/worker.js, or a bundler's `?worker&url`). */
  worker: string;
  /** MediaPipe's WebAssembly loader (vision_wasm_module_internal.js). */
  wasmLoader: string;
  /** MediaPipe's WebAssembly (vision_wasm_module_internal.wasm). */
  wasmBinary: string;
  /** The segmentation model (selfie_segmenter_landscape.tflite). */
  model: string;
}

/** The effect as the worker sees it. An image comes separately, as a bitmap. */
export type WorkerEffect = { kind: 'blur'; strength: number } | { kind: 'image' };

export type ToWorker =
  | { type: 'init'; assets: Omit<EngineAssets, 'worker'>; tier: Tier }
  | {
      type: 'start';
      session: number;
      effect: WorkerEffect;
      background: ImageBitmap | null;
      /** Insertable streams: frames in and out. */
      readable?: ReadableStream<VideoFrame>;
      writable?: WritableStream<VideoFrame>;
      /** Fallback: the worker draws on this canvas (the page captures it) and asks for frames at `fps`. */
      canvas?: OffscreenCanvas;
      fps?: number;
    }
  | { type: 'input'; session: number; readable: ReadableStream<VideoFrame> }
  | { type: 'frame'; session: number; bitmap: ImageBitmap }
  | { type: 'update'; session: number; effect: WorkerEffect; background: ImageBitmap | null }
  | { type: 'stop'; session: number }
  /** Testing: fail every running effect, as a lost GPU would. */
  | { type: 'fail' };

/** 'csp': the page's CSP blocked WebAssembly. 'load': a file couldn't be fetched. 'start'/'stopped': see 30406/30407. */
export type WorkerErrorKind = 'csp' | 'load' | 'start' | 'stopped';

export type FromWorker =
  | { type: 'ready'; delegate: 'GPU' | 'CPU'; tier: Tier }
  | { type: 'started'; session: number }
  | { type: 'tick'; session: number }
  | { type: 'stats'; session: number; fps: number; p50: number; p95: number; tier: Tier }
  | { type: 'error'; session: number | null; kind: WorkerErrorKind; detail: string };
