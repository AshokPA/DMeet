import type { DMeetVideoEffects } from '@dmeet/effects';
// URLs only: the files are fetched by the effects worker when someone first uses an effect.
import worker from '@dmeet/effects/worker?worker&url';
import model from '@dmeet/effects/assets/selfie_segmenter_landscape.tflite?url';
import wasmLoader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';

/**
 * Test switches (the app passes them only with ?debug=true): `allow-software` runs on a software GPU
 * (headless Chrome); `unsupported` acts as if the GPU were a software one, to show the unsupported state.
 */
export type EffectsTestMode = 'allow-software' | 'unsupported' | null;

let loading: Promise<DMeetVideoEffects> | null = null;

/**
 * The one background-effects engine for the app, loaded on first use (a lazy chunk; the worker,
 * WebAssembly and model come only when an effect starts or the engine is prepared). The pre-join
 * preview and the meeting share it, so the warm-up happens once.
 */
export function loadEffectsEngine(testMode: EffectsTestMode = null): Promise<DMeetVideoEffects> {
  loading ??= import('@dmeet/effects')
    .then(({ createVideoEffects }) => {
      const engine = createVideoEffects({ assets: { worker, wasmLoader, wasmBinary, model }, allowSoftwareRenderer: testMode === 'allow-software' });
      if (testMode !== 'unsupported') return engine;
      return {
        ...engine,
        checkSupport: () => Promise.resolve({ supported: false, reason: 'software-renderer' as const }),
        start: engine.start.bind(engine),
        prepare: engine.prepare.bind(engine),
        simulateFailure: engine.simulateFailure.bind(engine),
      };
    })
    .catch((err: unknown) => {
      loading = null; // a failed chunk download can be retried
      throw err;
    });
  return loading;
}

/** Debug only: runs blur on a drawn test track and counts processed frames for 2 s (npm run test:prod). */
export async function selfTest(testMode: EffectsTestMode = null): Promise<{ supported: boolean; reason?: string; frames: number; error?: string }> {
  const engine = await loadEffectsEngine(testMode);
  const support = await engine.checkSupport();
  if (!support.supported) return { supported: false, reason: support.reason, frames: 0 };
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;
  let n = 0;
  const draw = setInterval(() => {
    n++;
    ctx.fillStyle = n % 2 ? '#123' : '#456';
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = '#fc8';
    ctx.fillRect(220 + (n % 20), 80, 200, 240);
  }, 33);
  const input = canvas.captureStream(30).getVideoTracks()[0]!;
  try {
    const processor = await engine.start(input, { type: 'background-blur', strength: 1 });
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = new MediaStream([processor.output]);
    await video.play();
    let frames = 0;
    const end = Date.now() + 2000;
    await new Promise<void>((resolve) => {
      const count = () => {
        frames++;
        if (Date.now() < end) video.requestVideoFrameCallback(count);
        else resolve();
      };
      video.requestVideoFrameCallback(count);
      setTimeout(resolve, 4000);
    });
    processor.stop();
    return { supported: true, frames };
  } catch (err) {
    return { supported: true, frames: 0, error: String((err as Error)?.message ?? err) };
  } finally {
    clearInterval(draw);
    input.stop();
  }
}
