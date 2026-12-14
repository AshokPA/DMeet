// Copies the engine's runtime files next to dist/worker.js, where createVideoEffects() looks for them by
// default: MediaPipe's WebAssembly and its loader, the segmentation model, and MediaPipe's licence notices.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const mediapipe = dirname(require.resolve('@mediapipe/tasks-vision'));
const out = new URL('../dist/assets/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const file of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) copyFileSync(join(mediapipe, 'wasm', file), new URL(file, out));
copyFileSync(new URL('../assets/selfie_segmenter_landscape.tflite', import.meta.url), new URL('selfie_segmenter_landscape.tflite', out));
mkdirSync(new URL('third-party/mediapipe/', out), { recursive: true });
for (const file of ['LICENSE', 'NOTICE']) copyFileSync(join(mediapipe, file), new URL(`third-party/mediapipe/${file}`, out));
console.log('effects assets copied');
