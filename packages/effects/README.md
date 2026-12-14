# @dmeet/effects

Background blur and image backgrounds for the DMeet SDK (`@dmeet/core` 0.3 or later) in desktop browsers.

- **On the device.** A selfie-segmentation model (MediaPipe's, self-hosted) finds the person in each camera frame, and WebGL2 blurs or replaces the rest. Frames, masks and pictures never leave the browser: only the processed camera track is sent.
- **Off the main thread.** Segmentation and compositing run in one module Worker. On Chrome and Edge frames stream straight in and out (insertable streams), so a hidden tab isn't throttled; other browsers use a canvas path driven by the worker's own clock.
- **Fails closed.** If the engine can't start or stops while running, the SDK turns the camera off rather than sending unprocessed video.

## Use

```ts
import { DMeet } from '@dmeet/core';

const dmeet = new DMeet({
  serverUrl,
  // Loaded only when someone first uses an effect:
  videoEffects: () => import('@dmeet/effects').then((m) => m.createVideoEffects()),
});

const support = await dmeet.checkVideoEffectsSupport();
if (support.supported) await meeting.setVideoEffect({ type: 'background-blur' });
```

The SDK's README covers `setVideoEffect`, the events and the error ids (30401 to 30407).

`createVideoEffects(options)` returns the engine, with two extras:

| Member | What |
|---|---|
| `prepare()` | Downloads the worker, WebAssembly and model and warms the GPU up. The first run takes several seconds (shader compilation), so call it while the person is on a pre-join screen, behind a "Getting your background ready" message. Later effects start at once. |
| `checkSupport()` | `{ supported, reason?, tier? }`. Unsupported: no WebGL2 (`no-webgl2`), a software GPU (`software-renderer`), a mobile browser (`mobile-browser`), no module workers (`no-worker`), no WebAssembly SIMD (`no-wasm`) or a CSP without `'wasm-unsafe-eval'` (`blocked-by-csp`). |
| `start(track, effect)` | For your own pre-join preview: a processor whose `output` track you show. Stop it (`processor.stop()`) before `join()`. |
| `simulateFailure()` | Testing only: fails every running effect, as a lost GPU would. |

| Option | Default | What |
|---|---|---|
| `assets` | next to `dist/index.js` | URLs of `worker`, `wasmLoader`, `wasmBinary` and `model`. Pass them when your bundler moves files (see below). |
| `tier` | `'auto'` | `'full'` (720p, every frame), `'lite'` (960×540, at most 24 fps, segments every 2nd frame) or `'auto'` (lite on machines with 4 or fewer cores). A full-tier engine moves to lite by itself if frames take too long for 3 seconds. |
| `maxImageBytes` | 15 MB | The largest background picture |
| `allowSoftwareRenderer` | `false` | Runs on a software GPU (SwiftShader). Slow: for automated tests only. |

Also exported: `readImageFile(file)` (checks type and size, downscales to at most 1920×1080 and re-encodes as JPEG, which drops EXIF and location data; returns the image and a 320×180 thumbnail), `checkImageFile`, `isSoftwareRenderer`, `chooseTier` and `isMobileBrowser`.

## Performance

Measured in Chrome on an 8-core laptop (Intel Iris Xe) with a 1280×720, 30 fps camera, 256×144 segmentation input, insertable streams:

| | Per frame (p50 / p95) | Sent | First use | Extra GPU-process memory |
|---|---|---|---|---|
| GPU (default, full tier) | 18.6 / 21.9 ms | 30 fps | about 3.2 s (`prepare()`) | about 65 MB |
| CPU (fallback, lite tier: masks every 2nd frame) | 15.7 / 28 ms | 24 fps | about 0.6 s | about 20 MB |

The same numbers hold with Chrome limited to 4 cores, with the tab hidden, and on the canvas path (full: 15.9 / 19.2 ms, 28.7 fps). `stats()` returns the p95 and fps; the processor also keeps the median as `processingMsP50`.

The engine uses the GPU and falls back to the CPU, at the lite tier, when the GPU delegate can't start.

The frame is shrunk for the segmenter with WebGL (and read back with `readPixels`), not by drawing it into a 2D canvas: in Chrome, drawing a `VideoFrame` into a worker's 2D `OffscreenCanvas` every frame held about 1 GB in the GPU process.

## Files and Content-Security-Policy

| File | Size | Compressed (gzip) |
|---|---|---|
| `dist/index.js` (the engine, main thread) | about 17 KB | about 6 KB |
| `dist/worker.js` (worker, with MediaPipe's tasks-vision) | about 226 KB | |
| `dist/assets/vision_wasm_module_internal.wasm` | 14.7 MB | 4.2 MB (brotli 2.9 MB) |
| `dist/assets/vision_wasm_module_internal.js` (WebAssembly loader) | 337 KB | |
| `dist/assets/selfie_segmenter_landscape.tflite` (model) | 250 KB | |

Serve them from your own origin, compressed, with a long cache. Everything is fetched only when an effect is first used or `prepare()` is called. Nothing is loaded from a CDN.

Your Content-Security-Policy needs two additions:

```
script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'
```

`'wasm-unsafe-eval'` lets the page compile WebAssembly; it does not allow JavaScript `eval` or `new Function`. The worker is a same-origin module worker (no `blob:` workers). Without the first, `checkSupport()` says `blocked-by-csp` and effects fail with 30402. `connect-src` must allow the files' origin, and the origin of any picture URL you pass (or pass the bytes).

**Bundlers.** The default asset URLs are resolved next to `dist/index.js` at run time, which works when the package is served as is. If your bundler copies or renames files, import their URLs and pass them as `assets`. With Vite:

```ts
import worker from '@dmeet/effects/worker?worker&url';
import model from '@dmeet/effects/assets/selfie_segmenter_landscape.tflite?url';
import wasmLoader from '@dmeet/effects/assets/vision_wasm_module_internal.js?url';
import wasmBinary from '@dmeet/effects/assets/vision_wasm_module_internal.wasm?url';

createVideoEffects({ assets: { worker, wasmLoader, wasmBinary, model } });
```

and set `worker: { format: 'es' }` in `vite.config.ts`.

## Browsers

Desktop Chrome and Edge 94+ (insertable streams), Firefox and Safari (canvas path), with a hardware GPU. Mobile browsers and React Native aren't supported yet.

## Licences

This package is DMeet's. It bundles MediaPipe's tasks-vision (Apache-2.0) and the MediaPipe selfie segmentation model (Apache-2.0); see `NOTICE` and `dist/assets/third-party/mediapipe`.
