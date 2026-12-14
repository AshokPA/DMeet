import { ImageSegmenter } from '@mediapipe/tasks-vision';

/** The model's input size (the landscape selfie segmenter). Frames are shrunk to this before segmenting. */
export const MASK_WIDTH = 256;
export const MASK_HEIGHT = 144;
/** How much of the new mask goes into the smoothed one each frame: less flicker at the edges. */
const SMOOTHING = 0.65;

export type Delegate = 'GPU' | 'CPU';

/** True for errors that mean the page's CSP blocked WebAssembly (no 'wasm-unsafe-eval'). */
export function isCspError(err: unknown): boolean {
  return /Content Security Policy|unsafe-eval|wasm-eval/i.test(String((err as { message?: unknown })?.message ?? err));
}

/**
 * MediaPipe's selfie segmenter. Inference runs on the GPU delegate by default and falls back to the
 * CPU (XNNPACK) when the GPU one can't start. One instance serves every session in the worker.
 */
export class Segmenter {
  private lastTimestamp = 0;

  private constructor(
    private readonly segmenter: ImageSegmenter,
    readonly delegate: Delegate,
  ) {}

  /** Loads the model on `preferred`, or on the CPU if that fails. Runs two frames so the first real one is fast. */
  static async create(assets: { wasmLoader: string; wasmBinary: string; model: string }, preferred: Delegate): Promise<Segmenter> {
    const fileset = { wasmLoaderPath: assets.wasmLoader, wasmBinaryPath: assets.wasmBinary };
    const make = async (delegate: Delegate) => {
      const segmenter = await ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: assets.model, delegate },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
        ...(delegate === 'GPU' ? { canvas: new OffscreenCanvas(1, 1) } : {}),
      });
      const instance = new Segmenter(segmenter, delegate);
      instance.warmUp();
      return instance;
    };
    if (preferred === 'CPU') return make('CPU');
    try {
      return await make('GPU');
    } catch (err) {
      if (isCspError(err)) throw err;
      return make('CPU');
    }
  }

  /**
   * Person-ness 0 to 1 per pixel of `image`, the frame already shrunk to MASK_WIDTH×MASK_HEIGHT
   * (the compositor does that on the GPU). Don't shrink camera frames with a 2D canvas here: drawing
   * a VideoFrame into a worker's 2D canvas every frame grows the GPU process by about 1 GB in Chrome.
   */
  segment(image: ImageData): Float32Array {
    // VIDEO mode needs rising timestamps across every session in this worker.
    this.lastTimestamp = Math.max(this.lastTimestamp + 1, Math.round(performance.now()));
    const result = this.segmenter.segmentForVideo(image, this.lastTimestamp);
    try {
      const mask = result.confidenceMasks?.[0];
      if (!mask) throw new Error('no confidence mask');
      return mask.getAsFloat32Array().slice();
    } finally {
      result.close();
    }
  }

  close(): void {
    this.segmenter.close();
  }

  /** The GPU delegate compiles its shaders on the first frames (several seconds): do it now, not on camera. */
  private warmUp(): void {
    const grey = new ImageData(new Uint8ClampedArray(MASK_WIDTH * MASK_HEIGHT * 4).fill(128), MASK_WIDTH, MASK_HEIGHT);
    for (let i = 0; i < 2; i++) this.segment(grey);
  }
}

/** Blends a new mask into the smoothed one (in place) and writes it as bytes for the GPU. */
export function smoothMask(next: Float32Array, smoothed: Float32Array, out: Uint8Array, first: boolean): void {
  for (let i = 0; i < next.length; i++) {
    const v = first ? next[i]! : smoothed[i]! + (next[i]! - smoothed[i]!) * SMOOTHING;
    smoothed[i] = v;
    out[i] = Math.max(0, Math.min(255, Math.round(v * 255)));
  }
}
