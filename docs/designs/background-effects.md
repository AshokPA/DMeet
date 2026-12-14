# Background effects (blur and virtual backgrounds)

Status: built

Scope: background blur and image (virtual) backgrounds on your own camera. Noise suppression is a separate gap (`docs/feature-gaps.md` line 28); it only shows up here where the processing pipeline could be shared. Filters, touch-up, AI-generated and video backgrounds are not in scope (`docs/feature-gaps.md` lines 112–113).

## Research

### Daily

**Behaviour and API (daily-js)**

- Turned on with `updateInputSettings({ video: { processor: { type, config } } })`. `type` can be `'none'`, `'background-blur'`, `'background-image'` or `'face-detection'`. Only one video processor runs at a time, so setting a new type turns off the previous one. [updateInputSettings]
  - `background-blur`: `config.strength` is a float from 0 to 1. The default is 1, the strongest blur. [updateInputSettings]
  - `background-image`: `config.source` is an HTTP(S) URL or an `ArrayBuffer`. Formats are .jpg, .jpeg and .png. No size or dimension limit is documented. [updateInputSettings]
  - No preset image library in the API: not found. [updateInputSettings]
- **Before join:** `inputSettings` can be passed to `join()` / `DailyCallOptions`. `startCamera()` takes `DailyCallOptions` too, so the processor can be on for the pre-join preview. [media settings], [DailyCallOptions]
- **Reading state:** `getInputSettings()` returns the current processor type. Changes fire `input-settings-updated`. [getInputSettings], [media settings]
- **Errors:**
  - Invalid fields or wrong types throw at once.
  - A failure after the processor starts fires a nonfatal `video-processor-error`. The processor turns off, its settings are cleared and `input-settings-updated` fires. **The camera is turned off so unprocessed video isn't broadcast.** [updateInputSettings]
- **Support check:** `Daily.supportedBrowser().supportsVideoProcessing`. It needs WebGL2, plus OffscreenCanvas according to the media settings guide. Supported on desktop Chrome 77+, Firefox 97+ and Safari 15.4+. "Mobile browsers are not currently supported." React Native isn't supported either. [supportedBrowser], [media settings]
- **First use:** the first call can take a few seconds, with a short video interruption. Later toggles are faster. [Daily blur blog, Jan 2022]
- **Daily Prebuilt (hosted UI):** the room or domain property `enable_video_processing_ui` defaults to true and shows the blur controls. [changelog 0.20.0], [Daily blur blog] A Daily blog demo lets users pick preloaded backgrounds or upload their own through `updateInputSettings()`. [Daily video backgrounds blog] A Prebuilt picker with presets: not found in the docs.
- **Low-end devices:** since Dec 2025, Prebuilt turns background effects off by itself when it detects a WebGL software renderer. [changelog]

**Tech, assets and CSP**

- **Engine:** video processing is "powered by Banuba" and needs WebGL2. [supportedBrowser] The older provider used MediaPipe from `cdn.jsdelivr.net/npm/@mediapipe/`. [Daily blur blog] `dailyConfig.useLegacyVideoProcessor` (default false) prefers the legacy provider, which was the default until daily-js 0.56.0. [DailyCallOptions]
- **CSP:**
  - `connect-src https://*.banuba.cloud` is needed for backgrounds and blur, so models and assets come from a third-party CDN. [Daily CSP guide]
  - `script-src` needs `'wasm-unsafe-eval'` with `avoidEval: true`. Before 0.85.0 it needed `'unsafe-eval'`. [Daily CSP guide], [changelog]
  - The sample policy has `worker-src 'self' blob:`. [Daily CSP guide]
- **Scaling:** all on the client. The server only sees the processed track (implied by the API; Daily doesn't say so explicitly). CPU and frame-rate figures for blur: not found.

**Edge cases**

- Processor failure turns the camera off (see Errors above). [updateInputSettings]
- How the processor behaves across camera switches or camera off: not found.
- Late join, reconnect, host leaving: not relevant, because the effect is local to the sender (from general knowledge, not checked).

### Zoom

**Behaviour (Zoom Workplace apps)** [KB0060387], [KB0061066]

- **Where it's chosen:**
  - Desktop, before a meeting: Settings > Video & effects > Virtual backgrounds.
  - Desktop, during a meeting: the arrow next to Video > Video & effect settings.
  - Mobile, during a meeting: More > Settings > Virtual backgrounds.
  - iOS outside a meeting needs app 6.5.0+.
  - Web app: the arrow next to video > Choose Background.
- **Options:** None, Blur, default images or videos, and recent uploads. Desktop also has AI-generated backgrounds and an "I have a green screen" toggle.
- **Uploads:**
  - Images: 24-bit PNG or JPG/JPEG, up to 15 MB. Match the camera's aspect ratio, or use at least 1280x720 if unsure.
  - Videos: MP4 or MOV, from 360p to 1080p.
  - Mobile and the web app document image uploads only.
- **Persistence:** "Enabling blur saves it as your default video background", so it applies to future meetings. Turning on blur removes the current virtual background. [KB0061066]
- **Live switching:** changing the background while the video is on updates the live session.
- **Resolution:** without a green screen, outgoing video is capped at 720p. [KB0060007]

**Admin controls** [KB0079460], [KB0067433]

- **Levels:** account, group and user. Locking at a level stops the levels below from changing it.
- **Settings:**
  - Virtual background (on/off)
  - Allow use of videos as virtual backgrounds
  - **Allow users to upload custom backgrounds** (off means only admin-provided images)
  - **Manage virtual backgrounds** (admin-provided defaults; Zoom ships five)
  - **Require users to always use virtual background**
  - Reset virtual backgrounds to default after each meeting
  - AI-generated backgrounds
- **Required background:** if the device can't support it, the user's video is turned off. Needs desktop app 5.6.6+.
- **Admin images:** users must sign out and back in to get new ones. Admins can't upload videos.
- **Plans:**
  - Managing default backgrounds: Pro, Business, Education or Enterprise.
  - AI backgrounds: Pro, Business or Enterprise.
  - Blur and VB on Basic (free): not found.

**System requirements** [KB0060007], [KB0065520]

| Platform | Requirement |
|---|---|
| Web app | ChromeOS or Chrome/Edge, at least 4 logical cores. Blur requirements for the web app aren't stated separately. |
| Feature comparison table | The web app supports Chrome 102+, Edge 102+, Firefox 105+ and Safari 16.4+, and marks VB as available. This conflicts with the row above. |
| Windows/macOS/Linux | Per-CPU tables. For example, Linux image VB needs i5-6000+ or 4+ cores at 2 GHz. Blur has the same requirements as "image without green screen". |
| Android | Android 8+, arm64 with 8+ cores, 3 GB RAM, Adreno 540+/Mali G72+, listed manufacturers only |
| iOS | iPhone 8 or newer; iPad 5th gen or newer |

VB without a green screen isn't supported in the desktop app inside a virtual machine (VDI). [KB0060007]

**Video SDK for web (`@zoom/videosdk`), API shape** [Zoom Web SDK stream]

- `stream.isSupportVirtualBackground(): boolean`
- `stream.updateVirtualBackgroundImage(imageUrl: string | 'blur' | undefined, cropped?: boolean)`. `undefined` removes the effect. `cropped` crops to 16:9 (default false). Returns `''` on success or an `Error`.
- `stream.previewVirtualBackground(canvas: HTMLCanvasElement, imageUrl, cropped?)` previews before start. If the video is on, it applies to the current video.
- `stream.stopPreviewVirtualBackground()` and `stream.getVirtualbackgroundStatus(): VirtualBackgroundStatus` (fields not documented on that page).
- No blur strength parameter (blur is one string value).

**Video SDK browser support** [Zoom browser support], [Zoom SAB]

- Desktop Chrome, Firefox, Safari and Edge. Not iOS/iPadOS or Android browsers.
- Firefox and Safari need SharedArrayBuffer (cross-origin isolation) for WebAssembly video. Chrome can skip it with the `enforceVirtualBackground` init option. [changelog 1.6.2]
- In an iframe, SAB is needed on both the parent and the iframe.
- Forum reply: Chrome and Safari 18+ support it by default, subject to GPU. [devforum]

Native Video SDKs (iOS, Android, React Native) use a separate `VirtualBackgroundHelper`, with `isSupportVirtualBackground` and then add/list/set/remove items. [Zoom Android VB], [Zoom iOS VB]

**Tech:** Zoom's segmentation and rendering tech isn't documented. No published engineering post found.

### Google Meet

**Behaviour** [Meet help: computer], [Meet help: Android], [Meet help: iOS]

- **Before joining:** a one-click Blur button on the self-view, or "Backgrounds and effects" under the preview.
- **During a meeting:** Video settings > Blur background (one click), or open "Backgrounds and effects".
- **Backgrounds tab:**
  - Two blur levels, "slightly blur" and "blur"
  - Add your own image, or choose a preset
  - Presets include static, seasonal and immersive backgrounds, and styles
  - Other tabs have Filters and Appearance (touch-up, lighting); out of scope here
- **Removing effects:** "Turn off visual effects" on the self-view, pick one or "Remove all". A badge shows how many effects are on.
- Turning on an effect turns on your camera.
- The self-view is mirrored; others see it the right way round.
- Video may be cropped for others, so part of the background may not show.
- **Limits:**
  - Up to **30 locally stored backgrounds per user**, uploads and AI-generated together.
  - Upload file type and size limits for users: not found.
- **Guests:** people who aren't signed in, or who knock to join, can change their background or effects **only once per meeting**.
- Persistence across meetings: not found on these pages.
- **Mobile:**
  - Tap Effects on the self-view, before or during a meeting. Same slight/full blur, upload and presets.
  - Android 9+ (Galaxy S9 / Pixel 3 class or newer); iPhone 8+, iPad 5th gen+, iOS 12+.

**Requirements and cloud fallback** [Meet help: computer]

- **Browsers:** Chrome/Edge 114+, Firefox 110+, Safari 16.4+ (Mac), ChromeOS Chrome 114+.
- WebGL is required, with graphics acceleration on ("Major Performance Caveat: No").
- **Cloud processing:**
  - Meet prefers cloud processing on devices with 4 or fewer cores (fewer than 8 logical cores), and on VDI without a GPU.
  - It covers blur, curated, uploaded, AI and company backgrounds, and lighting.
  - Only some Workspace editions and regions get it.
  - It's said to save battery and CPU.
- Effects raise CPU and battery use; turn them off on low battery.

**Admin controls** [Workspace admin: backgrounds], [Workspace Updates 2021]

- **Where:** Admin console > Apps > Google Workspace > Google Meet > Meet video settings > Visual effects. It can be set per organizational unit or group (groups take priority). Changes take up to 24 hours.
- **Checkboxes:**
  - "Users can replace their background with an image"
  - "...with custom images they provide themselves"
  - "...with stock seasonal images"
  - "...with a custom image provided by you"
  - "Users can use special effects"
  - A separate blur option isn't listed.
- **Company images:**
  - Up to **15 per OU/group**, JPEG only, landscape, at most 1920x1080.
  - They're served from a shared drive with "anyone with the link" view access.
  - Outside participants in your users' meetings can use them too.
- **Whose setting applies:** the organizer's setting decides whether participants can change backgrounds or use custom images. [Workspace Updates 2021]
- Education users may be limited to stock or seasonal images. [Workspace admin: backgrounds]

**Tech (published engineering post)** [Google Research: Meet Web ML]

- **Runtime:**
  - On-device MediaPipe in the browser, compiled to WebAssembly.
  - TFLite models with XNNPACK; WebAssembly SIMD gives more than 2x speed.
  - Inference runs on the CPU, rendering on WebGL2.
- **Model:**
  - MobileNetV3-small encoder, 193K parameters, about 400 KB after float16 quantization.
  - Input is downscaled to 256x144 (64 MFLOPs) or 160x96 (27 MFLOPs).
- **Rendering:**
  - A joint bilateral filter refines the low-resolution mask.
  - Blur is bokeh-like, with strength per pixel, run at low resolution and then blended.
  - Replacement uses "light wrapping" to soften edges and reduce halos.
- **Performance at 720p input:**

  | Device | Model | Inference | Full pipeline |
  |---|---|---|---|
  | MacBook Pro 2018 | 256x144 | 8.3 ms | 14.3 ms (70 FPS) |
  | Celeron N3060 Chromebook | 160x96 | 16.1 ms | 30 ms (33 FPS) |

- **Low-end devices:** switch to the lighter model and skip mask refinement.

### Comparison

| | Daily | Zoom | Google Meet |
|---|---|---|---|
| Who can use it | Every participant. In Prebuilt, the room or domain decides whether the UI shows. | Every participant, if the admin has turned VB on | Every participant; the organizer's admin policy decides. Guests can change it only once per meeting. |
| Default | Off per user. Prebuilt UI on (`enable_video_processing_ui` true). | Feature on/off by admin. The user's choice of blur or image persists as their default. | Off per user. Admin options per OU/group. |
| Blur | `strength` 0–1 (default 1) | One level ("Blur") | Two levels (slight, full) |
| Image backgrounds | URL or ArrayBuffer; jpg/png | Presets (5 default) + uploads (PNG/JPG ≤15 MB) + admin images | Presets + uploads (≤30 stored per user) + company images (≤15, JPEG, ≤1920x1080) |
| Video backgrounds | No | Yes (MP4/MOV) | Immersive (animated) presets |
| Pre-join | Yes (inputSettings at join / startCamera) | Yes (settings; SDK `previewVirtualBackground`) | Yes (one-click blur on preview) |
| Admin controls | Prebuilt UI flag only | Enable, allow uploads, manage defaults, require VB, reset after meeting, lockable | Enable, allow own uploads, allow presets, company images, special effects |
| Browser support | Desktop Chrome 77+, Firefox 97+, Safari 15.4+; WebGL2 | Desktop browsers; SAB needed on Firefox/Safari for SDK | Chrome/Edge 114+, Firefox 110+, Safari 16.4+; WebGL |
| Mobile web | No | No (SDK) | Native apps only (documented) |
| Native/RN SDK | RN: no | Native helper API | n/a |
| Low-end handling | Auto-off on WebGL software renderer (Prebuilt) | Hardware minimums; video off if "required" can't run | Lighter model; cloud processing on ≤4-core devices |
| Processing | On device (Banuba, third-party CDN) | On device (tech not published) | On device (MediaPipe/TFLite/WebGL2), cloud fallback on some editions |
| Failure | `video-processor-error`, camera turned off | Required VB on unsupported device: video off | not found |

### What DMeet has today

- **No background-effects code.** A Grep for `blur|background|segmentation|processor|insertable|captureStream` in `packages/*/src`, `apps/web/src` and `middleware/src` finds only CSS blur in UI chrome.
- **Roadmap:**
  - `docs/feature-gaps.md` line 27 lists it as a gap ("in plan"); line 28 has noise suppression.
  - `docs/plan.md` line 175 (Phase 4): "Virtual backgrounds (a custom image or background blur), video filters, and noise suppression (client-side)."
  - `docs/plan.md` line 32: the SDK has zero runtime dependencies.
- **Places a processor would hook in:**
  - Camera capture: `captureCamera()` in `packages/core/src/media/capture.ts`.
  - Sending: `Publisher.replaceTrack('camera', track)` in `packages/core/src/media/publisher.ts`.
  - Camera lifecycle in `packages/core/src/meeting.ts`:
    - `setCameraEnabled()`: off stops and releases the track
    - `switchCamera()` and `flipCamera()`: both call `restartCamera()`
    - camera restart near line 1022
  - So a processed track has to be rebuilt on each camera change.
- **Pre-join preview:**
  - `apps/web/src/features/meeting/hooks/use-camera-preview.ts`
  - `apps/web/src/features/meeting/components/prejoin/PreJoinScreen.tsx`, which releases the camera before join because some cameras can't be opened twice
  - The effect has to be shown in the preview and carried into the meeting.
- **CSP:** `deploy/install.sh` line 303, mirrored in `tests/e2e/prod.test.mjs`:
  - `script-src 'self'`: no `'wasm-unsafe-eval'`, no CDN
  - `connect-src 'self' wss://<domain>`
  - `img-src 'self' data: blob:`
  - No `worker-src`, so workers fall back to `script-src 'self'`.
  - So a WASM model or third-party CDN won't load today. It needs a self-hosted model plus `'wasm-unsafe-eval'`, or a WebGL-only path with no WASM.
- **Preferences:** the shared preferences store in `@dmeet/shared` (persisted as `dmeet.preferences`, per `apps/web/public/theme-init.js`) is where a per-device "last background" would live.
- **Server side:** nothing is needed in the DMeet server or StreamHub. The media server forwards the processed track like any other camera track.

**Constraints for DMeet**

- **`@dmeet/core` dependencies:** zero runtime dependencies, ES2020, Hermes-safe, no DOM in the core path.
  - A segmentation model, WASM and WebGL code can't be a dependency of `@dmeet/core`.
  - Options: a pluggable "video processor" interface in core (Daily-like shape), with the web implementation in a separate optional package or in `apps/web`.
- **React Native:**
  - `react-native-webrtc` has no built-in frame-processing hook. Third-party approaches use native processors or forks (Stream's `@stream-io/video-filters-react-native`, LiveKit's fork, Margelo/VisionCamera). [RN search results]
  - Daily doesn't support RN; Zoom uses native helpers.
  - Mobile effects need a native module, so they're out of scope for the first web version.
- **Background tab throttling (Chrome):**
  - `requestAnimationFrame` stops in hidden tabs.
  - Timers run at most once per second. Pages with a live `MediaStreamTrack` are spared the 1-minute "intensive" throttling but still get the 1-second limit. [Chrome timer throttling]
  - So a main-thread canvas + `captureStream()` pipeline drops to about 1 fps when the tab is hidden.
  - A Worker with `MediaStreamTrackProcessor`/`VideoTrackGenerator` (insertable streams) avoids that, but support is uneven:
    - Chrome: partial since 94, exposed on window, with the older `MediaStreamTrackGenerator` name
    - Safari: 18+ (worker only, per spec)
    - Firefox: not shipped
  - [caniuse MSTP], [caniuse VTG], [Mozilla blog], [MDN insertable streams]
- **OS-level blur:** Chrome had a `backgroundBlur` constraint/capability on `MediaStreamTrack` (origin trial to Chrome 117). ChromeOS and macOS can only observe it; Windows can control it. It could detect when the OS already blurs. [Chrome background blur]
- **Model options:**
  - MediaPipe `SelfieSegmenter` (landscape 144x256, float16): about 34 ms CPU / 34 ms GPU on a Pixel 6. [MediaPipe image segmenter]
  - The docs load the WASM from jsDelivr by default; self-hosting is possible (from general knowledge, not checked).
  - Model file size isn't stated on that page. Meet's in-house model is about 400 KB. [Google Research]

### Must have / nice to have

**Must have** (all three do these, or users will expect them):

- Background blur, on/off, on the user's own camera.
- Replace the background with an image: a small set of built-in presets plus the user's own upload (jpg/png). Size limit is a design choice; Zoom caps uploads at 15 MB.
- Choose it before joining (pre-join preview shows the effect) and change it during the meeting, with a live preview.
- Processing happens on the device. Unprocessed video is never sent while an effect is being applied.
- If the effect fails, turn the camera off rather than send the raw background, and tell the user (Daily's documented behaviour).
- Capability check: hide or disable the option on unsupported browsers and devices (no WebGL2, software renderer, mobile web), like `supportsVideoProcessing` and `isSupportVirtualBackground`.
- The effect survives camera switch, camera off/on and reconnect: the SDK re-applies it to the new track.
- The choice is remembered per device for the next meeting (Zoom does this; Meet keeps uploaded backgrounds locally).
- SDK API: one method to set or clear the effect, a state getter, a change event and an error event. Every call rejects with `DMeetError`. `@dmeet/core` stays dependency-free.
- Works under DMeet's strict CSP: no third-party CDN, model and WASM self-hosted.

**Nice to have:**

- Blur strength (Daily 0–1) or two levels (Meet slight/full).
- Company admin controls: turn backgrounds off, allow or deny custom uploads, company-provided images (Zoom and Meet both have these; a fit for DMeet's company suite).
- Require a background (Zoom). If the device can't run it, video stays off.
- Lighter model on low-end devices; auto-off on a WebGL software renderer (Daily Prebuilt).
- Keep processing at full frame rate when the tab is hidden (Worker + insertable streams where supported).
- Detect OS-level blur (`backgroundBlur` capability) and don't double-process.
- Guests limited in changing effects (Meet: once per meeting).
- React Native support through a native processor module (later phase).

**Leave out:**

- Video backgrounds, AI-generated backgrounds, green screen, filters, touch-up and lighting. They're separate gaps (`docs/feature-gaps.md` lines 112–113) with high CPU cost.
- Cloud or server-side processing (Meet's fallback). It would send raw video to a server, which costs a lot and goes against on-device privacy. StreamHub forwards media and doesn't transcode.
- A third-party effects SDK or CDN (Daily's Banuba). It conflicts with the zero-dependency SDK, the strict CSP and self-hosting.
- Native iOS/Android SDKs. The project rule is React Native only.

### Sources

- [updateInputSettings](https://docs.daily.co/reference/daily-js/instance-methods/update-input-settings)
- [getInputSettings](https://docs.daily.co/reference/daily-js/instance-methods/get-input-settings)
- [supportedBrowser](https://docs.daily.co/reference/daily-js/static-methods/supported-browser.md)
- [media settings](https://docs.daily.co/docs/daily-js/advanced/media-settings)
- [DailyCallOptions](https://docs.daily.co/reference/daily-js/daily-iframe-class/properties)
- [Daily CSP guide](https://docs.daily.co/docs/guides/privacy-and-security/content-security-policy)
- [Daily changelog](https://docs.daily.co/changelog)
- [Daily changelog 0.20.0](https://docs.daily.co/changelog/020-2021-10-28)
- [Daily blur blog](https://www.daily.co/blog/add-background-blur-to-a-daily-call-with-our-newest-api/)
- [Daily video backgrounds blog](https://www.daily.co/blog/adding-video-backgrounds-to-a-daily-call-in-a-browser-app/)
- [KB0060387 Changing your virtual background](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0060387)
- [KB0060007 VB system requirements](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0060007)
- [KB0061066 Blurred background](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061066)
- [KB0079460 Enabling or disabling VB](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0079460)
- [KB0067433 Requiring VB](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0067433)
- [KB0065520 Features by platform](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065520)
- [Zoom Web SDK stream](https://marketplacefront.zoom.us/sdk/custom/web/modules/stream.html)
- [Zoom browser support](https://developers.zoom.us/docs/video-sdk/web/browser-support.md)
- [Zoom SAB](https://developers.zoom.us/docs/video-sdk/web/sharedarraybuffer.md)
- [Zoom Web SDK changelog 1.6.2](https://developers.zoom.us/changelog/video-sdk/web/1.6.2/)
- [devforum](https://devforum.zoom.us/t/issue-with-local-video-rendering-when-using-virtual-background-blur/121704)
- [Zoom Android VB](https://developers.zoom.us/docs/video-sdk/android/video/virtual-backgrounds/)
- [Zoom iOS VB](https://developers.zoom.us/docs/video-sdk/ios/video/virtual-backgrounds/)
- [Meet help: computer](https://support.google.com/meet/answer/10058482?hl=en)
- [Meet help: Android](https://support.google.com/meet/answer/10058482?hl=en&co=GENIE.Platform%3DAndroid)
- [Meet help: iOS](https://support.google.com/meet/answer/10058482?hl=en-GB&co=GENIE.Platform%3DiOS)
- [Workspace admin: backgrounds](https://knowledge.workspace.google.com/admin/meet/control-backgrounds-and-special-effects-for-google-meet-users?hl=en)
- [Workspace Updates 2021](https://workspaceupdates.googleblog.com/2021/01/admin-control-for-background-replacement-in-Google-Meet.html)
- [Google Research: Meet Web ML](https://research.google/blog/background-features-in-google-meet-powered-by-web-ml/)
- [MediaPipe image segmenter](https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter)
- [Chrome background blur](https://developer.chrome.com/blog/background-blur)
- [Chrome timer throttling](https://developer.chrome.com/blog/timer-throttling-in-chrome-88)
- [caniuse MSTP](https://caniuse.com/mdn-api_mediastreamtrackprocessor)
- [caniuse VTG](https://caniuse.com/mdn-api_videotrackgenerator)
- [Mozilla blog](https://blog.mozilla.org/webrtc/unbundling-mediastreamtrackprocessor-and-videotrackgenerator/)
- [MDN insertable streams](https://developer.mozilla.org/docs/Web/API/Insertable_Streams_for_MediaStreamTrack_API)
- [RN search results: Stream RN filters](https://getstream.io/video/docs/react-native/advanced/apply-video-filters)
- [Margelo VisionCamera + WebRTC](https://blog.margelo.com/building-videocall-app-with-filters)

## Design

### Summary

Background blur (two levels) and image backgrounds (presets plus your own uploads) on your own camera, processed **only on the device**. There's no change to the protocol, the DMeet server, StreamHub, the API or the database.

- **`@dmeet/core`** gets a small, dependency-free *video effects* slot. It has a Daily-shaped `setVideoEffect({ type, ... })` and an injectable engine interface (`DMeetOptions.videoEffects`, the same pattern as the `webrtc` option, `packages/core/src/dmeet.ts:21`). It also gets the fail-closed rules: the raw camera is never sent while an effect is asked for.
- **A new sellable package, `@dmeet/effects`**, is the browser engine. It runs MediaPipe's selfie segmenter (Apache-2.0, self-hosted WASM and model) in a Worker and composites with WebGL2. Frames come in and go out through insertable streams where the browser has them, and through a canvas with a worker clock where it doesn't. The web app loads it lazily, so the main bundle doesn't grow.
- **The choice is remembered per device** in the shared preferences store. Uploaded images stay in the browser's IndexedDB and are never uploaded anywhere.
- This needs one CSP change: `'wasm-unsafe-eval'` plus `worker-src 'self'` (open question 3). The no-WASM alternative is option B.

### Where it lives

| Part | Where | Packages and files |
|---|---|---|
| Effect state, fail-closed rules, re-applying on camera changes, engine interface (types only) | Client SDK (live meeting, local only) | `packages/core/src/media/video-effects.ts` (new: types plus a `CameraEffects` helper class, so `meeting.ts` at 1,158 lines doesn't grow much), `meeting.ts`, `dmeet.ts`, `index.ts`, `error-ids.ts`, `media/media-errors.ts`, `README.md`, `CHANGELOG.md` |
| Segmentation and compositing (WASM, WebGL2, Worker, DOM) | New package `packages/effects` → `@dmeet/effects` (browser-only, sellable add-on) | `src/index.ts` (engine factory, `checkSupport`), `src/support.ts`, `src/pipeline/{insertable,canvas}.ts`, `src/worker/{worker,segmenter,compositor}.ts`, `src/shaders/*.glsl.ts`, `src/image.ts`, `src/health.ts` |
| Store mirror (current effect) | `@dmeet/react` | `packages/react/src/store.ts`, `hooks.ts` (`useVideoEffect`), `index.ts` |
| The chosen effect per device, preset catalogue, upload limits, error toast | `@dmeet/shared` (no DOM) | `stores/preferences.ts`, new `lib/background-effects.ts`, `hooks/use-meeting-notifications.ts`, `stores/room-ui.ts` |
| Picker UI, preview with the effect, upload library (IndexedDB), engine loader | Web app | `apps/web/src/features/meeting/effects/*` (new), `prejoin/PreviewTile.tsx`, `prejoin/PreJoinScreen.tsx`, `hooks/use-camera-preview.ts`, `room/ControlBar.tsx`, `room/TileMenu.tsx`, `panels/SidePanel.tsx`, `lib/dmeet-client.ts` |
| Preset images and engine assets | Same origin, hashed under `/assets/*` (Vite `?url` imports) | `apps/web/src/assets/backgrounds/*`; WASM, worker and model come from `@dmeet/effects` |
| CSP | Caddy and the prod test | `deploy/install.sh:303`, `tests/e2e/prod.test.mjs:15-28` |
| Text | i18n | `packages/i18n/src/locales/{en,ar}.json` |

Not touched: `middleware/*` and StreamHub, which forward the processed track like any camera track. Also untouched are `packages/contracts`, `services/*` and `packages/db`; nothing is stored on a server in v1. And `packages/core/src/protocol.ts`: effect failures go to Insights through the existing `client.media_error` event (`protocol.ts:239`, `middleware/src/signaling/handlers.ts:19`), with a 304xx error id.

**Why a separate package instead of `apps/web`:**
- **Sellability.** It's part of what an SDK customer buys; Daily ships it inside daily-js. Electron gets it through `apps/web`.
- **Clean core.** It keeps WASM, WebGL and DOM code out of `@dmeet/core`, which stays zero-dependency, ES2020 and Hermes-safe.
- **One interface for every platform.** React Native can later plug in its own native engine through the same interface. Other options considered: keeping it inside `apps/web` is simpler but not reusable; putting it in `@dmeet/shared` isn't allowed, because that package can't contain DOM code.
- **Dependencies and licences.** `@dmeet/effects` may depend on `@mediapipe/tasks-vision` (Apache-2.0, not GPL), and it ships the NOTICE that licence needs.

### Interfaces

**Protocol:** none. **REST:** none. **Database:** none.

**SDK (`@dmeet/core`)**, named to match Daily's processor `type` values:

```ts
/** What to do with your camera's background. */
export type VideoEffect =
  | { type: 'none' }
  /** strength 0 to 1, default 1 (Daily's range). The DMeet app uses 0.5 ("soft") and 1 ("full"). */
  | { type: 'background-blur'; strength?: number }
  /** source: an http(s)/blob:/data: URL or the image bytes. JPEG, PNG or WebP, at most 15 MB. */
  | { type: 'background-image'; source: string | ArrayBuffer };

export type VideoEffectsUnsupportedReason =
  'no-webgl2' | 'software-renderer' | 'no-worker' | 'no-wasm' | 'blocked-by-csp' | 'mobile-browser' | 'no-engine';

export interface VideoEffectsSupport {
  supported: boolean;
  reason?: VideoEffectsUnsupportedReason;
  /** 'lite' on machines with fewer cores: segments every 2nd frame, smaller output. */
  tier?: 'full' | 'lite';
}

/** Implemented by @dmeet/effects (browser) or a future React Native module. No DOM types beyond MediaStreamTrack. */
export interface VideoEffectsEngine {
  checkSupport(): Promise<VideoEffectsSupport>;
  /** Resolves once the first processed frame is ready. Never resolves with the input track. */
  start(input: MediaStreamTrack, effect: Exclude<VideoEffect, { type: 'none' }>): Promise<VideoEffectProcessor>;
}

export interface VideoEffectProcessor {
  /** Stable for the processor's lifetime: camera switches swap the input, not the output. */
  readonly output: MediaStreamTrack;
  setInput(track: MediaStreamTrack): Promise<void>;
  update(effect: Exclude<VideoEffect, { type: 'none' }>): Promise<void>;
  /** Runtime failure (GPU context lost, stalled frames). The SDK fails closed. */
  onError(listener: (err: unknown) => void): () => void;
  stats(): { fps: number; processingMsP95: number; tier: 'full' | 'lite' };
  stop(): void;
}
```

| Addition | Shape | Notes |
|---|---|---|
| `DMeetOptions.videoEffects` | `VideoEffectsEngine \| (() => Promise<VideoEffectsEngine>)` | The function form lets apps `import('@dmeet/effects')` on demand. Loaded once per `DMeet`. |
| `dmeet.checkVideoEffectsSupport()` | `Promise<VideoEffectsSupport>` | `{ supported: false, reason: 'no-engine' }` when no engine is passed. Never rejects. Daily: `supportedBrowser().supportsVideoProcessing`. |
| `JoinOptions.videoEffect` | `VideoEffect` | Applied before the first publish (Daily's `inputSettings` at join). |
| `meeting.setVideoEffect(effect)` | `Promise<void>` | Allowed in `idle`, `connecting`, `waiting` and `joined`. Before the camera runs, it's stored and applied when it does. In `ended` it rejects with 91006. Calls are queued; the last one wins. |
| `meeting.videoEffect` | `VideoEffect` getter | `{ type: 'none' }` by default. Daily: `getInputSettings()`. |
| Event `videoEffectChanged` | `{ effect: VideoEffect; previous: VideoEffect }` | Fires on every change, including the automatic reset after a failure. Daily: `input-settings-updated`. |
| Event `videoEffectError` | `DMeetError` (304xx) | Fires after the SDK has already failed closed. Daily: `video-processor-error`. Also sent to Insights as `client.media_error` (`meeting.ts:1013-1017`). |

**Fail-closed rules in the SDK** (`CameraEffects` in `media/video-effects.ts`, called from `meeting.ts`):

1. **One source for the outgoing track.** Every place that hands the camera to the publisher or to `local._setTrack` asks `outgoingCamera()`: the processor's `output` when an effect is set, the raw track otherwise. Those places are `meeting.ts:380,387,707,734,1023-1024`.
2. **Join with an effect** (`meeting.ts:319-327`). The raw camera is captured and `engine.start()` runs before `publisher.start` (`meeting.ts:734`). If it fails, the SDK:
   - stops the raw track and sets `cameraOff`;
   - resets the effect to `none`;
   - emits `videoEffectError`;
   - carries on with the join, as camera problems do today (`meeting.ts:288`).
3. **Turning an effect on with the camera running** (raw → effect). The SDK starts the processor on the current raw track, then `replaceTrack('camera', output)` (`publisher.ts:54-62`, no renegotiation). If the start fails: `replaceTrack(null)`, camera off, `set-media-state { cameraOff: true }`, reset to `none`, emit the error and reject.
   - This follows Daily: the user asked to hide their background, so the SDK doesn't keep sending it.
4. **Changing from one effect to another** uses `processor.update()`, with the same track and no gap. **Turning the effect off** (`none`) means `replaceTrack(raw)`, then `processor.stop()`.
5. **Camera switch or flip** (`restartCamera`, `meeting.ts:1019`). Stop the raw track, capture the new one, then `processor.setInput(newRaw)`.
   - The output track doesn't change, so there's no `replaceTrack`, and the raw track never reaches the sender.
   - Today's `replaceTrack` at `meeting.ts:1023` only runs when there's no effect.
6. **Camera off** (`meeting.ts:381-384`). `replaceTrack(null)`, then the raw track stops. The processor stays warm and idle, holding no camera.
   - **Camera on** (`meeting.ts:376-380`): capture, `setInput`, then `replaceTrack(output)`.
   - A host stopping your video (`meeting.ts:911-915`) goes through the same path.
7. **Runtime error** (`onError`). The order is:
   - `replaceTrack('camera', null)` first, queued ahead of anything else;
   - then camera off, `set-media-state`, `processor.stop()`;
   - then reset to `none`, `videoEffectChanged`, `videoEffectError`.
8. **Reconnect.**
   - Media kept: nothing to do, since the same tracks are still sending.
   - New publisher: `publisher.start` uses `outgoingCamera()` (`meeting.ts:734`).
9. **Leave or ended** (`finish`, `meeting.ts:1128`): `processor.stop()`.

**`@dmeet/effects`** (public):
- `createVideoEffects(options?)` returns a `VideoEffectsEngine`.
- Options:
  - `assets?: { worker, wasmLoader, wasmBinary, model }` (URLs; defaults resolve next to the package's `dist`);
  - `allowSoftwareRenderer?` (tests only);
  - `maxImageBytes?` (default 15 MB);
  - `tier?: 'auto' | 'full' | 'lite'`.
- `readImageFile(file)` validates type and size and decodes and downscales an image to at most 1920×1080. It re-encodes as JPEG, which drops EXIF/GPS, and returns `{ blob, thumbnail }`. The web app's upload library uses it.

**`@dmeet/react`:** the store gets `videoEffect: VideoEffect`, updated on `videoEffectChanged`. New hook: `useVideoEffect()`.

**`@dmeet/shared`:**
- `preferences.ts` gains `videoEffect: BackgroundChoice` and `setVideoEffect()`. The type is:
  ```ts
  type BackgroundChoice =
    | { kind: 'none' }
    | { kind: 'blur'; level: 'soft' | 'full' }
    | { kind: 'preset'; id: PresetId }
    | { kind: 'upload'; id: string };
  ```
  The store version stays 1, and the default `{ kind: 'none' }` is filled in by persist's merge (`preferences.ts:53-54`). Only the small choice is stored there, not image bytes: on the web that store is `localStorage` (`storage.ts:72`).
- New `lib/background-effects.ts` holds:
  - `BACKGROUND_PRESETS` (id, i18n alt-text key, asset name);
  - `UPLOAD_LIMITS = { maxBytes: 15 MB, maxStored: 10, types: ['image/jpeg','image/png','image/webp'] }`;
  - `checkBackgroundUpload({ type, size, stored })`, which returns an i18n key or null;
  - `toVideoEffect(choice, resolveImage)`, the mapping to the SDK type.
- `use-meeting-notifications.ts` adds a `videoEffectError` toast through `errorDetails`, following the `mediaError` handler at line 104.
- `room-ui.ts:4`: `RoomPanel` gains `'backgrounds'`.

**Error ids.** These are new, with `errors.<id>` keys in en and ar, the snapshot, and a re-run of `npx tsx packages/core/scripts/error-docs.ts`. Block 304 is new, after 30301 (`error-ids.ts:663`). `deviceOfErrorId` treats block 304 as `'camera'` (`media-errors.ts:96`).

| Id | Name | Cause | Legacy code |
|---|---|---|---|
| 30401 | `VIDEO_EFFECT_NOT_SUPPORTED` | This browser or device can't run effects (`reason` in params: no WebGL2, software renderer, mobile browser, no worker, no WASM) | `media-error` |
| 30402 | `VIDEO_EFFECT_BLOCKED_BY_CSP` | The page's Content-Security-Policy blocks WebAssembly or the worker (`'wasm-unsafe-eval'` / `worker-src` missing) | `media-error` |
| 30403 | `VIDEO_EFFECT_LOAD_FAILED` | The engine's model, WASM or worker couldn't be downloaded (offline, 404) | `media-error` |
| 30404 | `VIDEO_EFFECT_IMAGE_INVALID` | The background image couldn't be read: wrong type, corrupt, or the URL failed | `media-error` |
| 30405 | `VIDEO_EFFECT_IMAGE_TOO_LARGE` | The background image is over the size limit (`maxMb`) | `media-error` |
| 30406 | `VIDEO_EFFECT_START_FAILED` | Any other failure while starting the effect; the camera was turned off | `media-error` |
| 30407 | `VIDEO_EFFECT_STOPPED` | The effect failed while running (GPU context lost, frames stalled); the camera was turned off | `media-error` |
| 91009 | `VIDEO_EFFECTS_NOT_CONFIGURED` | `setVideoEffect` with an effect, but no `videoEffects` engine passed to `new DMeet()` | `invalid-state` |
| 91010 | `VIDEO_EFFECT_INVALID` | Unknown `type`, `strength` outside 0–1, or a missing `source` (`field` in params) | `invalid-request` |

### Permissions and security

- **Who may do it:** everyone, on their own camera only. There's no server check, because nothing reaches the server except the already-processed track, the same as any camera track. Nobody can apply an effect to someone else.
- **Admin controls are deferred** (open question 1). If they're added, note that any "turn off backgrounds" or "require a background" policy is **enforced on the client only**. A modified client can always send raw or processed video, which is true for Zoom and Meet too. The policy would travel in the join ticket's `settings` (`PreJoinScreen.tsx:72-73` already reads `muteOnEntry` and `videoOffOnEntry` from it), so it would need contracts and API changes and no protocol change.
- **Input limits:**
  - `strength` must be in 0–1;
  - `type` must be one of the three;
  - image types are JPEG, PNG or WebP, at most 15 MB (Zoom's cap);
  - images are decoded only by the browser (`createImageBitmap`) and downscaled to at most 1920×1080;
  - at most 10 stored uploads per device.
  - The engine checks again, so a customer app can't hand it a 200 MB buffer.
- **Rate limits:** no server calls, so none are needed. Locally, `setVideoEffect` calls are queued and coalesced (last wins), so rapid clicking in the picker can't stack GPU pipelines.
- **What a malicious client could try,** and the answer to each:
  - **Send raw video while showing an effect in its own self-view.** It's their own camera; nothing to defend.
  - **Feed a crafted image.** It goes only to the browser's image decoder, and is re-encoded before storage.
  - **Point `source` at a third-party URL.** The DMeet app's CSP (`connect-src 'self'`, `img-src 'self' data: blob:`) blocks it. SDK customers have their own CSP.
  - **Load the engine from another origin.** Not possible: no CDN, and `script-src 'self'`.
- **CSP:** `'wasm-unsafe-eval'` only allows compiling WebAssembly. It doesn't allow `eval` or `new Function` for JS. `worker-src 'self'` keeps workers same-origin (no `blob:`).
- **Privacy and retention:**
  - Video frames, masks and the model never leave the device. Only the composited track is sent.
  - Uploaded images live in the browser's IndexedDB on that device until the user deletes them or clears site data. They're never sent to the DMeet API, so there's no server retention to define.
  - The choice is kept in `dmeet.preferences` (localStorage).
  - Insights gets only the error id, the code and the reason (`meeting.ts:1016`), never image names.

### Scaling

Everything runs on the sender's device. The cost is per person who turns an effect on, and it doesn't depend on how many people are in the meeting. Receivers decode an ordinary video stream.

| | 2 people | 50 people | 500 people | Several DMeet servers |
|---|---|---|---|---|
| Fan-out (messages per change) | 0 extra. A change is a local `replaceTrack` (`publisher.ts:58`), with no renegotiation and no `set-media-state` unless it fails closed (1 message, as for a normal camera toggle) | 0 extra | 0 extra. **O(1)** per change, with no server involvement | Nothing crosses servers |
| Sender CPU/GPU (720p30, full tier, est.) | Segmentation 8–15 ms per frame on a mid laptop (Meet: 8.3 ms inference and 14.3 ms full pipeline on a 2018 MacBook Pro), plus 1–3 ms GPU compositing. About 25–45% of one core | Same, plus decoding up to 49 tiles (`GALLERY_MAX`, `packages/shared/src/lib/stage-layout.ts:48`), which the effect doesn't change | Same: the gallery is capped at 49 tiles, so receive load is the same as at 50 | — |
| Lite tier (≤4 logical cores, or p95 over budget for 3 s) | Segment every 2nd frame and reuse the mask; output 960×540 at 24 fps. Meet's Celeron figure is 30 ms per frame, which needs lite | Same | Same | — |
| Receivers | Unaffected | Unaffected | Unaffected | — |
| DMeet server | 0 | 0 | 0 | 0 |
| StreamHub | Same handles and no renegotiation. Bitrate is the same or slightly lower, since a blurred or static background encodes cheaper | Same | Same. Simulcast layers come from the processed track (`publisher.ts:155`), with the same encode cost | — |
| Valkey and PostgreSQL | Only on failure: one `client.media_error` event into the existing queue | Same | Same. At most one event per failing sender | Worker unchanged |
| State | In the browser: processor, worker and GPU textures. Nothing on servers. A server restart or reconnect keeps the processor running (rules 8 and 9) | Same | Same | — |
| Hot paths | Per frame, all inside `@dmeet/effects`: one `VideoFrame` in, segment, composite, one `VideoFrame` out. Every input frame is `close()`d, or the camera stalls. Nothing per frame in `@dmeet/core`, React or the store | | | |

### Client performance

- **Bundle:**
  - The main bundle doesn't change. It's 688 KB today (`apps/web/dist/assets/index-*.js`, 704,448 bytes) against the 500 KB target (review F25); this feature doesn't make that worse.
  - The picker UI is a lazy chunk (about 10–15 KB est.). `@dmeet/effects` loads with `import()` only when an effect is chosen, or when a saved effect exists on the pre-join screen (prefetched while the name is typed).
  - Sizes for option A, from the unpkg listing of `@mediapipe/tasks-vision@0.10.35`: `vision_bundle.mjs` 137 KB; `vision_wasm_module_internal.js` 322 KB; `vision_wasm_module_internal.wasm` 11.2 MB uncompressed (estimated 3–4 MB compressed; the spike measures it); selfie segmenter model about 250 KB (ML Kit model card: 249 KB).
  - All are hashed and served from `/assets/*` with the existing immutable cache (`deploy/install.sh:323-324`), so the download happens once per browser.
  - Check that Caddy's `encode` (`install.sh:293`) compresses `application/wasm`, and add a matcher if it doesn't.
- **Load time:** the first use costs the download plus about 1–3 s (est.) for compile, model init and shader warm-up. The engine is a singleton in `apps/web/src/lib/dmeet-client.ts`, so the pre-join preview pays this once and the meeting reuses the compiled module. Only the camera is reopened.
- **Re-renders:** none per frame. The UI reads `useVideoEffect()` and `usePreferences((s) => s.videoEffect)` with selectors. The video element gets the output track once (stable across camera switches).
- **CPU, battery, heat:**
  - Segmentation runs off the main thread (Worker), so it doesn't hurt UI or audio timing.
  - The lite tier and auto-downgrade handle weak machines. Turning the camera off idles the processor: no input frames, no work.
  - Mobile browsers aren't supported in v1 (`reason: 'mobile-browser'`), as with Daily and Zoom's web SDK.
- **Memory:**
  - WASM heap about 30–60 MB (est.). GPU textures at 720p are about 4 RGBA buffers, roughly 15 MB.
  - `VideoFrame`s are closed at once; the stall watchdog catches leaks.
  - `processor.stop()` terminates the worker and frees the GL context.
- **Hidden tab:**
  - On the insertable-streams path (Chrome and Edge 94+; Safari 18+, worker only), frames drive the loop, so there's no `requestAnimationFrame` or timer and no throttling.
  - On the canvas fallback (Firefox), a timer in a dedicated Worker drives frame capture, avoiding the main-thread limit of one timer per second in hidden tabs.
  - If the output still drops under 5 fps for 5 s while hidden, the last good frame repeats. Raw video is never sent.
- **React Native:** the shared code adds no DOM. `@dmeet/core` adds only types plus a small controller, in ES2020. RN apps pass no engine and get `reason: 'no-engine'`, so the UI hides the picker. `@dmeet/effects` is browser-only and is never imported by `@dmeet/react` or `@dmeet/shared`.

**Capability check** (`checkSupport`). Effects are unsupported if any of these hold:
- WebGL2 isn't available on an `OffscreenCanvas` (or a canvas).
- The renderer is software: `WEBGL_debug_renderer_info` matches SwiftShader, llvmpipe or Microsoft Basic Render. This follows Daily Prebuilt's auto-off.
- `WebAssembly.validate` of a SIMD probe fails.
- Compiling a tiny module throws a CSP error (`blocked-by-csp`).
- There's no Worker.
- It's a mobile browser (`navigator.userAgentData?.mobile`, or a coarse pointer with a phone-sized screen).

Tier: `navigator.hardwareConcurrency ≤ 4` gives `lite`.

### Failure modes

- **Reconnect partway through** (the seat is held for 30 s): the processor and the tracks are untouched.
  - With media kept, the same sender goes on sending the processed track.
  - With a new publisher, `publisher.start(outgoingCamera())` sends the processed track.
  - The effect is never dropped by a reconnect.
- **Late joiner:** needs nothing. They receive a normal video track. No state goes on the wire.
- **The host leaves:** no effect. Effects belong to each sender.
- **Two hosts racing:** no shared state. A host's "stop video" (`meeting.ts:911`) goes through rule 6; when the person turns the camera on again, the effect comes back.
- **StreamHub or Valkey is down:** no effect on processing. Failure events are lost only if Valkey is down, as for other `client.*` events.
- **The engine fails to load or start:** fail closed (rules 2, 3 and 7), with the camera off and a toast "Error 30403/30406 · Ref". On the pre-join screen the preview shows the camera-off state with the error and the reference, as `preview-error` does today (`PreJoinScreen.tsx:114-121`).
- **A runtime failure** (GPU context lost, driver reset, input frames flowing but no output for 3 s): rule 7. The camera goes off at once and the self-view shows camera off. The user can turn the camera on without the effect, or choose the effect again.
- **Camera unplugged while processing:** the raw track ends. The processor sees no input, which isn't an error. The existing camera error path handles the device.
- **The saved effect can't be used** (a stored upload was cleared, or the device is now unsupported): the shared `toVideoEffect` falls back to `none` before join, with a notice on the pre-join tile ("Your saved background isn't available") so it's visible before Join. Open question 7 asks whether to start with the camera off instead.
- **Pre-join to meeting handoff:**
  - `camera.release()` (`PreJoinScreen.tsx:65`) also stops the preview processor.
  - Join passes `videoEffect` in `JoinOptions` (`PreJoinScreen.tsx:67-74`).
  - The SDK starts a new processor on the meeting's camera, using the warm engine.
  - So the first sent frame is already processed, and the camera is still never opened twice.
- **Older SDK versions and a newer server:** no protocol change, so nothing breaks. An older app sees normal video from people using effects.
- **A newer SDK with no engine passed:** `setVideoEffect({ type: 'none' })` resolves; any other effect rejects with 91009.
- **Hidden tab on the fallback path:** a lower frame rate, never raw video (see above).

### Options considered (and the recommendation)

**Segmentation engine**

| | A. MediaPipe tasks-vision, self-hosted WASM (+ WebGL2 compositing) | B. Own WebGL2-shader inference of the selfie model (no WASM) | C. TensorFlow.js WebGL backend with the selfie model |
|---|---|---|---|
| CSP | Needs `'wasm-unsafe-eval'` + `worker-src 'self'`. The spike must confirm it doesn't need `'unsafe-eval'` | No change | No change expected (WebGL shaders, no WASM). Verify that no `new Function` is used |
| Download (first use) | About 11.7 MB raw (11.2 MB WASM + 459 KB JS), about 3.5–4.5 MB compressed (est.), plus a 250 KB model | About 40 KB JS + about 250–400 KB weights | About 1 MB JS min (about 250 KB gzip, est.) + model |
| Speed (720p) | Meet's numbers: 8–14 ms per frame on a laptop. MediaPipe's own figure is about 34 ms on a Pixel 6 | Potentially the fastest (all GPU, est. 3–6 ms) | Shader compile warm-up 1–3 s; per-frame cost close to A's GPU path (est.) |
| Quality and risk | Proven (Meet's lineage), Google-maintained. Risk: the 11 MB WASM and Emscripten glue under CSP | Own implementation of depthwise convs, hard-swish and SE blocks; numerical parity tests; GPU driver quirks. High risk | TF.js is in maintenance mode; a large JS bundle |
| Time to build | About 9–11 days (with the frame pipeline and UI) | About 4–6 weeks | About 8–10 days |
| Licence | Apache-2.0 (code); model card licence checked in the spike | Model weights' licence applies | Apache-2.0 |

**Frame pipeline** (used with any engine). Recommended: both the insertable-streams path and the worker-clock fallback, chosen at runtime.

| | Insertable streams in a Worker (`MediaStreamTrackProcessor` → `VideoFrame` → `MediaStreamTrackGenerator`/`VideoTrackGenerator`) | Canvas + `captureStream()`, main thread with `requestAnimationFrame` | Canvas + `captureStream()`, worker clock + `bitmaprenderer` canvas |
|---|---|---|---|
| Browsers | Chrome/Edge 94+ (streams transferred to the worker); Safari 18+ (in the worker) | All | All, including Firefox |
| Hidden tab | Not throttled | **About 1 fps** (rAF stops; timers limited to once a second) | Close to full rate (the worker timer isn't the page's) |
| Copies | Zero-copy `VideoFrame` to texture | A `drawImage` per frame on the main thread | An `ImageBitmap` transfer per frame |
| Use | Primary | Not used | Fallback |

**Where the engine code lives:**
- **(1) `@dmeet/effects`.** Recommended. It's sellable, keeps the core clean, and RN can plug in an engine through the same interface.
- **(2) `apps/web/src/features/meeting/effects`.** About 1 day less work, but SDK customers can't use it.
- **(3) Inside `@dmeet/core`.** Rejected: it breaks zero dependencies, ES2020/Hermes and the no-DOM rule.

**Recommendation:** engine **A** with the dual frame pipeline, packaged as **`@dmeet/effects`** behind the core's engine interface.
- It's the shortest route to Meet-grade quality that holds on every supported desktop browser, and it costs nothing on any server at any meeting size.
- The one cost is the CSP token. `'wasm-unsafe-eval'` is narrow: it allows WebAssembly only, not JS eval.
- The engine interface means B can replace A later, with no change to the SDK API or the UI, if a no-WASM build becomes important.
- **Gate:** build step 0 is a 1-day spike. If tasks-vision needs `'unsafe-eval'` or `blob:` workers under our CSP, we switch to **C**, with the same interface, and report back before going on.

**Deferred, and why:**
- **Admin and company controls and company images:** these need contracts, API and ticket work, and enforcement is client-only. See open question 1.
- **Uploads synced across devices:** these need the uploads/storage service the backend doesn't have yet. See open question 2.
- **React Native:** needs a native frame-processor module; `react-native-webrtc` has no hook. See open question 4.
- **Video backgrounds, filters, touch-up, noise suppression** (`docs/feature-gaps.md:28,112-113`): the `@dmeet/effects` worker can host noise suppression later, through an audio worklet.
- **Detecting OS-level blur** (the `backgroundBlur` capability): it's only partly shipped in Chrome.
- **Guest limits** (Meet's "once per meeting"): no evident need.

### Build plan

Layer order from CLAUDE.md. Contracts, API and api-client: **no change**. Protocol and server: **no change**.

0. **Spike (1 day, gate).** Use a throwaway branch with `@mediapipe/tasks-vision` in a module worker, built with Vite and served by `tests/e2e/prod.test.mjs`'s server with the proposed CSP. Confirm:
   - it runs with no `'unsafe-eval'` and no `blob:`;
   - the WASM size over gzip and zstd;
   - p95 frame time on a 4-core and an 8-core machine;
   - the model card licence.

   Record the results in this doc. If it fails, switch to option C.
1. **SDK errors:** `packages/core/src/error-ids.ts` (30401–30407, 91009, 91010), `packages/core/test/error-ids.snapshot.json`, `packages/i18n/src/locales/{en,ar}.json` (`errors.304xx`, `errors.9100x`), `npx tsx packages/core/scripts/error-docs.ts` (union, README table, `docs/errors.md`), and `media/media-errors.ts` (block 304 → camera).
2. **SDK engine interface and controller:** new `packages/core/src/media/video-effects.ts` (types, validation, the `CameraEffects` class with rules 1–9 and the coalescing queue).
3. **SDK wiring:**
   - `packages/core/src/meeting.ts`: `JoinOptions.videoEffect`, `setVideoEffect`, `videoEffect`, the two events, and `outgoingCamera()` at lines 380, 387, 707, 734 and 1023–1024; also join (319–327), `setCameraEnabled`, `restartCamera` and `finish`.
   - `dmeet.ts`: the `videoEffects` option, the lazy engine and `checkVideoEffectsSupport`.
   - `index.ts` exports. `README.md` (a new "Background effects" section, the methods table and browser support), `CHANGELOG.md` (0.3.0, minor), and the API report if it's set up.
4. **New package `packages/effects`:**
   - `package.json` with `"license"` and NOTICE, and a dependency on `@mediapipe/tasks-vision` (pinned);
   - `tsup.config.ts` with two entries: the index and a self-contained worker;
   - `src/support.ts`, `src/index.ts`, `src/pipeline/insertable.ts`, `src/pipeline/canvas.ts`, `src/worker/worker.ts`, `src/worker/segmenter.ts`, `src/worker/compositor.ts` (blur: downsample, separable Gaussian, mask feather and temporal smoothing; image: cover-fit, edge light-wrap), `src/image.ts` (`readImageFile`), and the watchdog and auto-tier logic in `src/health.ts`;
   - root `package.json` workspaces/build order (core → effects → react → …) and `tsconfig` extends.
5. **React store:** `packages/react/src/store.ts` (`videoEffect`), `hooks.ts` (`useVideoEffect`), `index.ts`.
6. **Shared:** `packages/shared/src/stores/preferences.ts` (`videoEffect`, `setVideoEffect`), new `lib/background-effects.ts` (presets, limits, `checkBackgroundUpload`, `toVideoEffect`), `hooks/use-meeting-notifications.ts` (`videoEffectError`), `stores/room-ui.ts` (`'backgrounds'` panel), `index.ts`.
7. **Web:**
   - `lib/dmeet-client.ts` (pass `videoEffects: () => import('@dmeet/effects').then(...)` with Vite `?url`/`?worker&url` asset URLs).
   - `vite.config.ts` (alias `@dmeet/effects` to the source; `optimizeDeps.include` for `@mediapipe/tasks-vision`, see the CLAUDE.md gotcha).
   - New `features/meeting/effects/`:
     - `use-video-effects.ts` (engine singleton, support query through TanStack Query, prefetch);
     - `background-library.ts` (IndexedDB store of uploads, no dependency);
     - `BackgroundPicker.tsx` (grid);
     - `BackgroundPanel.tsx` (in-call side panel with a live self-preview);
     - `LazyBackgroundPicker.tsx`.
   - `hooks/use-camera-preview.ts` (run the preview track through the engine; `release()` also stops the processor); `prejoin/PreviewTile.tsx` (a backgrounds `IconButton`); `prejoin/PreJoinScreen.tsx` (pass `videoEffect` to join); `room/ControlBar.tsx` (a "Backgrounds" item in the phone More menu and a desktop button next to the camera); `room/TileMenu.tsx` (a "Backgrounds" item on your own tile); `panels/SidePanel.tsx` (the new panel); and `assets/backgrounds/*` (presets as WebP, 1280×720, at most 150 KB each, plus 320×180 thumbnails).
   - **UI** in DMeet's own design:
     - a `Card`-based grid on `bg-surface`;
     - option tiles `rounded-2xl` on `bg-surface-muted`;
     - the selected tile gets a Lagoon `ring-primary` and a Coral `bg-accent` check `Badge`;
     - lucide `Sparkles` (entry), `Ban` (none), `Droplet` / `Droplets` (soft and full blur), `ImagePlus` (upload), `X` (remove);
     - `animate-enter` stagger (off under reduced motion), a `Spinner` with "Getting your background ready" during the first load;
     - logical spacing for RTL, working at 390 px;
     - an unsupported state that explains the reason in a `Description`.
   - New testids: `effects-open`, `effects-panel`, `effect-option` (with `data-effect`), `effect-selected`, `effects-upload`, `effect-remove`, `effects-unsupported` (with `data-reason`), `effects-preparing`.
8. **CSP and deploy:**
   - `deploy/install.sh:303`: `script-src 'self' 'wasm-unsafe-eval'` and `worker-src 'self'`; check the Caddy encode for wasm.
   - `tests/e2e/prod.test.mjs:15-28`: the same CSP, `.wasm: application/wasm` and `.tflite: application/octet-stream` in `TYPES`.
   - The comment above the Caddy header (`install.sh:295-297`).
   - An `update.sh` note so existing servers get the new header.
9. **i18n:** `effects.*` (title, none, blurSoft, blurFull, upload, remove, preparing, presets.<id> alt text, unsupported.<reason>, uploadTooLarge, uploadType, uploadLimit, savedUnavailable, stoppedCameraOff), and `controls.backgrounds`. Write natural Arabic in `ar.json`.
10. **Docs:**
    - `packages/core/README.md`, `packages/effects/README.md` (integration and CSP requirements for customers);
    - `apps/web/CLAUDE.md` (testids, `features/meeting/effects`), the root `CLAUDE.md` layout table (`packages/effects`);
    - `docs/plan.md` (Phase 4 status, Decisions log: the engine choice, the CSP change, device-only uploads), `docs/features.md` (tick), `docs/feature-gaps.md:27`.

Estimate for option A: about 9–11 working days, including the spike.

### Test plan

**Unit tests** (`tsx --test`):
- `packages/core/test/video-effects.test.ts` uses a fake engine and the existing fake WebRTC. It checks that:
  - join with an effect publishes `output`, never the raw track (assert the arguments to `replaceTrack` and `start`);
  - when the engine start fails at join: camera off, publisher gets `null`, `videoEffectError` (30406), the join still resolves;
  - raw → effect failure: `replaceTrack(null)` comes before `set-media-state`, the promise rejects, the effect is `none`;
  - on a runtime `onError`, `replaceTrack(null)` is the first call;
  - `switchCamera` and `flipCamera` with an effect call `setInput`, not `replaceTrack`;
  - camera off then on re-applies the effect;
  - `none` restores raw and stops the processor;
  - effect → effect calls `update()`, not a restart;
  - before join, `setVideoEffect` is stored and applied at join;
  - in the `ended` state it rejects with 91006;
  - without an engine: 91009 (`none` resolves);
  - invalid strength or type: 91010 with `field`;
  - coalescing (three quick calls give one final state);
  - reconnect without kept media publishes `output`;
  - `finish` stops the processor;
  - `checkVideoEffectsSupport()` gives `no-engine` and never rejects.
- `packages/core/test/media-errors.test.ts`: `deviceOfErrorId(30401..30407)` is `'camera'`, and 30301 stays `null` (line 77). The registry snapshot is updated.
- `packages/effects/test/*.test.ts` (pure logic, no GPU):
  - software-renderer detection from renderer strings;
  - tier choice from cores and p95;
  - the watchdog (fake clock: input without output for 3 s gives an error; no input gives no error);
  - `readImageFile` limits (type and size; decoding stubbed);
  - the effect-update diff (blur strength change: no restart).
- `packages/react/test`: the store mirrors `videoEffectChanged`.
- `packages/shared/test/background-effects.test.ts`:
  - `checkBackgroundUpload` (types, 15 MB, the 10-item cap);
  - `toVideoEffect` (soft → 0.5, full → 1, a missing upload → `none` with the "unavailable" flag);
  - the preferences default and merge of old saved data with no `videoEffect`.

**Browser test** (`tests/e2e/web.test.mjs`; headless Chrome's fake camera; SwiftShader, so the page opens with `?debug=true&effects=allow-software`, which sets `allowSoftwareRenderer` only under debug):
1. Pre-join: open `effects-open` and choose `effect-option[data-effect=blur-full]`. Wait for `effect-selected`.
   - Sample the preview `<video>` into a canvas and check that the background's high-frequency energy (Laplacian variance of the frame's border region) drops by more than 50% against the unblurred baseline taken a moment earlier. The fake camera's pattern is sharp.
2. Join. Check `window.meeting.videoEffect.type === 'background-blur'`, and that `window.meeting.local.videoTrack` is not a `getUserMedia` track (its `label` differs from the camera's).
   - In the paired browser (`test:pair`), the remote tile shows frames: the existing video check, with the "fake camera stalled" caveat from CLAUDE.md.
3. Camera off, then on: the effect is still set and the track is still processed.
4. Choose a preset image, then `none`: the track label goes back to the camera's.
5. Upload: pick a small PNG fixture through `effects-upload`. It shows in the grid; delete it with `effect-remove`.
6. Fail closed: a debug hook `window.__dmeetEffectsFail()` (debug only) triggers `onError`. Check `control-camera` is in the off state, and a toast containing "30407" appears.
7. Screenshots of the picker and the in-call panel in light and dark, English and Arabic, plus 390×844; run axe on each.
8. Unsupported path: a second page without `effects=allow-software` shows `effects-unsupported[data-reason=software-renderer]`.

**Prod test** (`npm run test:prod`):
- The CSP constant gets `'wasm-unsafe-eval'` and `worker-src 'self'`, and `TYPES` gets `.wasm`.
- A new step loads `/?debug=true` and calls `window.__dmeetEffectsSelfTest()`. It lazy-loads the engine, runs `checkSupport()` and starts a processor on a `canvas.captureStream()` test track.
- Expect no `Refused to` or `Content Security Policy` console lines, `reason !== 'blocked-by-csp'`, and at least one output frame. This catches a missing CSP token or a hashed-asset path bug in the production build.

**Performance to measure** (recorded in this doc when built):
- `processor.stats()` p50/p95 processing ms and output fps at full and lite tiers. Target: full p95 ≤ 20 ms at ≥ 24 fps on a 4-core laptop. Test on Chrome, Edge, Firefox (fallback) and Safari 18.
- Renderer-process CPU (Chrome Task Manager) with the effect off and on, 720p30.
- Time to the first processed frame: cold cache and warm cache.
- Hidden tab: put the meeting tab in the background for 30 s; the paired receiver's inbound fps stays ≥ 20 (insertable path) and ≥ 10 (fallback).
- Memory after 10 on/off cycles and 5 camera switches: no growth over 20 MB (`performance.measureUserAgentSpecificMemory`, where available).
- Main bundle unchanged (`check.sh` F25 line). Record the sizes of the effects chunk and its assets (raw and compressed).

### Open questions

1. **Plans and admin controls: v1 or later?**
   - (a) Every plan, no admin controls in v1. **Recommended.** Nothing reads `organizations.plan` yet, and controls are client-enforced anyway.
   - (b) Every plan, plus a company "allow backgrounds" and "allow uploads" switch in v1: contracts, API, ticket settings and UI, about 2–3 extra days.
   - (c) Paid plans only, which first needs plan enforcement in the API and ticket.
   - Company-provided images and "require a background" would come after (b), either way.
2. **Uploaded backgrounds: this device only, or synced through the API?**
   - (a) Device-only, kept in IndexedDB. **Recommended:** private by default, no storage service needed (uploads are an open backend gap), matching Meet's "locally stored".
   - (b) Synced to the account. This needs object storage, an upload endpoint, size and virus limits, retention and quota, about 4–6 extra days after a storage service exists.
3. **CSP: add `'wasm-unsafe-eval'` + `worker-src 'self'`, or stay WASM-free?**
   - (a) Add them and use MediaPipe (option A). **Recommended:** about 9–11 days, proven quality, and the token allows WebAssembly only.
   - (b) TF.js WebGL (option C): no CSP change, about 8–10 days, a 1 MB JS chunk, and a library in maintenance mode.
   - (c) Our own WebGL2 inference (option B): no CSP change, the smallest download, about 4–6 weeks and high risk.
   - Note: the CSP is per page, so it can't be limited to meeting routes in our single-page app.
4. **Platforms in the first release.**
   - (a) Web (desktop browsers) and Electron through `apps/web`. Mobile browsers show "not supported" and React Native is deferred. **Recommended.**
   - (b) Also try mobile browsers on capable phones (Meet does via native apps only; Daily and Zoom don't), with more testing and battery risk.
   - (c) Include React Native now: needs a native frame-processor module, several weeks.
5. **Preset images: where from, and how many?**
   - (a) In-house DMeet-brand abstract images (Lagoon and Coral gradients, soft shapes), 4–6 of them. **Recommended:** no licensing risk, on-brand, and small (WebP at most 150 KB each).
   - (b) A mix of (a) with 2–3 CC0 or similarly licensed photos (an office, shelves, a plant wall). This needs a licence check and attribution file per image.
   - (c) Paid stock for 6–8 photos. The cost and licence terms decide.
   - Recommended count: 6 (Zoom ships 5).
6. **Blur control:** two levels in the UI ("soft" 0.5 and "full" 1.0) with 0–1 in the SDK (**recommended**), or a slider?
7. **A saved effect that can't run before join** (upload cleared, device now unsupported): start the camera normally with a visible notice (**recommended**), or start with the camera off?

## Spike results (step 0, 2026-12-12)

Setup:
- `@mediapipe/tasks-vision` **1.4.0** (latest; the design assumed 0.10.35) in a Vite-built **module** worker (`worker.format: 'es'`, `?url` assets).
- Served with the prod-test style server and the proposed CSP: `script-src 'self' 'wasm-unsafe-eval'`, `worker-src 'self'`, `connect-src 'self'`.
- Headless Chrome with the fake camera, on an 8-core i7-1165G7 with a real GPU (ANGLE D3D11, Intel Iris Xe).
- Frames go through `MediaStreamTrackProcessor` (window) and `MediaStreamTrackGenerator` (window), with the streams transferred to the worker. Segmentation input is downscaled to 256×144, using the landscape model. Compositing is a simple WebGL2 mix.

| Check | Result | Against the design |
|---|---|---|
| CSP | **Pass.** Loads and runs with only `'wasm-unsafe-eval'` + `worker-src 'self'`: no console violations, no `eval` or `new Function` in the glue (embind's `createNamedFunction` uses `defineProperty`), and no `blob:` workers. In a module worker, `importScripts` throws, and tasks-vision falls back to `import()` of the same-origin `vision_wasm_module_internal.js`. | As hoped |
| Licence | **Pass.** Code is Apache-2.0 (package `LICENSE` + a 1.4 MB `NOTICE`). The model is Apache-2.0: Google's `litert-community/MediaPipe-ImageSegmenter-Selfie-Landscape` card, and the file is byte-identical to the `storage.googleapis.com/mediapipe-models` one. | As hoped |
| WASM size | 14,754,828 B raw; gzip-9 4.20 MB; brotli-11 2.91 MB; zstd-19 3.08 MB | Raw is **32% over** (11.2 MB est.); compressed is within the 3–4 MB estimate |
| Other assets | Loader JS 337 KB, worker bundle (tasks-vision) 158 KB, model 250 KB | As estimated |
| Engine init (fetch from local server, compile, graph start) | 0.8–0.9 s | Within 1–3 s |
| **Inference, CPU delegate (XNNPACK, SIMD on, single thread: no cross-origin isolation)** | Static 256×144 image: **30 ms p50 / 41 ms p95.** In the pipeline: 29 ms p50 / 37 ms p95 per frame | **2–3× the 8–15 ms estimate.** Fails the "full p95 ≤ 20 ms" target **on an 8-core machine**. A 4-core machine can't be faster, because the WASM is single-threaded. |
| Inference, GPU delegate (WebGL2 in the worker, mask read back with `getAsFloat32Array`) | Static: 17 ms p50 / 24 ms p95. In the pipeline: **17 ms p50 / 20–21 ms p95** per frame | Borderline on the 20 ms target (could drop with `getAsWebGLTexture`, sharing MediaPipe's GL context) |
| GPU delegate first inference (shader compile) | **About 5–6 s**, blocking the worker | Over the 1–3 s first-use estimate |
| Full-resolution input (1280×720 straight into MediaPipe) | 45 ms p50 / 67 ms p95, and a 1280×720 mask | Must downscale first (as Meet does) |

Notes for the build:
- Headless Chrome's fake camera stalled at 2×2 in roughly half the runs (the known environment issue), so the browser test will need the usual re-run caveat.
- The fake camera's frame rate caps the pipeline at about 20 fps, so the fps figures above aren't the engine's limit.
- One early run hung with no frames until the page kept references to the raw track, processor and generator. Keep them referenced while processing.

**Gate outcome: stopped before building.** The CSP and the licence pass. The CPU frame time is far off the estimate (about 30/41 ms against 8–15 ms, and the ≤ 20 ms p95 target). Meeting the target needs the GPU delegate, which brings a 5–6 s first-use warm-up and depends on the GPU. That changes the performance design (the tiers, the "lite" rules and the first-use UX), so it's a decision for the user. Choices are in the implementer's report.

## Answers (2026-12-12)

The user approved the design ("Approve and build").

1. Plans and admin controls: (a) every plan, no admin controls in v1.
2. Uploads: (a) this device only, in IndexedDB.
3. CSP: (a) MediaPipe, self-hosted, adding `'wasm-unsafe-eval'` and `worker-src 'self'`. The step 0 spike still gates: if MediaPipe needs more than these, stop and report before switching engines.
4. Platforms: (a) desktop web and Electron; mobile browsers show "not supported"; React Native later. (Recommended default, not asked.)
5. Preset images: (a) 6 in-house DMeet-brand abstract images. (Recommended default, not asked.)
6. Blur: two levels, soft 0.5 and full 1.0; 0 to 1 in the SDK. (Recommended default, not asked.)
7. A saved effect that can't run before join: start the camera normally with a visible notice. (Recommended default, not asked.)

### Answer after the spike (2026-12-13)

The user chose option 1: MediaPipe on the GPU, with the CPU as fallback. This replaces the design's rule that inference runs on the CPU.
- Run inference on the GPU delegate by default.
- Warm the engine up while the pre-join screen is open. Hide the 5–6 s first use behind a "Getting your background ready" spinner.
- When the GPU delegate is weak, fails or is unavailable, fall back to the CPU at the "lite" tier (mask every 2nd frame, 24 fps).
- Keep references to the camera track and stream objects while processing (spike finding).

## Built (2026-12-13)

Built as designed, with the post-spike answer (GPU delegate, warm-up on the pre-join screen, CPU "lite" fallback). What differs:

- **Engine version and delegate:** `@mediapipe/tasks-vision` **1.4.0** (the design assumed 0.10.35). Inference uses the GPU delegate; if it can't start, the worker falls back to the CPU at the lite tier (mask every 2nd frame, 960×540, at most 24 fps). The segmentation input is downscaled to 256×144 first (the spike showed full resolution is too slow).
- **The worker stays warm:** `processor.stop()` doesn't end the worker; it's ended after 120 s with no effect running. The pre-join preview and the meeting then share one warmed-up GPU context instead of paying the 5–6 s warm-up twice.
- **Extra engine methods:** `prepare()` (download and warm up, used on the pre-join screen) and `simulateFailure()` (the `__dmeetEffectsFail()` test hook).
- **Warm-up trigger:** the pre-join screen warms the engine when a saved effect exists or the picker is opened, not for everyone who opens it, so people who never use effects don't download 4 MB.
- **Uploads go to the SDK as bytes,** not `blob:` URLs: the CSP's `connect-src 'self'` doesn't allow fetching `blob:`. `BackgroundImages.upload` in `@dmeet/shared` returns a URL or an `ArrayBuffer`.
- **Pre-join picker** is a card under the preview (not a dialog), so the preview stays visible; it also has `data-testid="effects-panel"`. Extra test ids: `control-backgrounds`, `tile-backgrounds`, `effects-saved-unavailable`.
- **A failed effect also clears the saved choice** (the shared `videoEffectError` handler sets it to none), and a failure in the pre-join preview turns the camera preference off, matching the meeting's fail-closed rule.
- **`setVideoEffect` is allowed while `reconnecting`** too (it only touches local tracks); it rejects with 91006 only once the meeting has ended.
- **`no-engine`** is also the reason when the engine's chunk can't be loaded.
- **Safari** uses the canvas fallback: the worker-only `VideoTrackGenerator` path wasn't built.
- **Support detection** runs on the main thread (WebGL2 on an `OffscreenCanvas`, renderer string, SIMD and CSP probes).
- **The model file** is checked in at `packages/effects/assets/selfie_segmenter_landscape.tflite` (Apache-2.0; `packages/effects/NOTICE`).
- **Test switches:** besides `effects=allow-software`, `?debug=true&effects=unsupported` simulates a software GPU, because headless Chrome on the dev machine has a hardware GPU. The debug hooks live in `apps/web/src/lib/effects-debug.ts` and load everything on call. The engine module is loaded with `import()` from `dmeet-client.ts`: a static import put it in a shared chunk that the main bundle imported back, and React was undefined on first load in production.
- **Deploy:** `INSTALL_VERSION` went to 3, so `update.sh` reruns `install.sh` and existing servers get the new CSP header. Caddy's encode block is unchanged: its default types include `application/wasm*` since Caddy 2.8 (checked in Caddy's source, `modules/caddyhttp/encode/encode.go`: present in v2.8.0 and v2.9.0, absent in v2.7.0), and `install.sh` installs the current stable release from Caddy's apt repository. Not checked on the VM itself.
- **i18n:** no `stoppedCameraOff` key; the 30407 error text says the camera was turned off. Extra keys: `effects.unsupportedTitle`, `effects.uploaded`, `effects.uploadHint`.
- **Version pins:** `middleware` and `services/api` now depend on `@dmeet/core` `^0.3.0` (the workspace version), and `@dmeet/react`'s peer range includes 0.3.
- **The frame is shrunk for the segmenter with WebGL,** not a 2D canvas (found while measuring memory, 2026-12-14; see below). The compositor uploads each frame once, a copy pass shrinks it to 256×144, `readPixels` reads it into a reused `ImageData`, and MediaPipe segments that. The processor's stats also carry the median, `processingMsP50`.
- **Browser tests** are in `tests/e2e/effects.web.mjs`, run at the end of `web.test.mjs` in a meeting of their own (Mira uses effects, Omar receives and checks dark Arabic). They cover all 8 steps of the test plan, including the receiver's video check.

Measured (Windows laptop, 8 cores, Intel Iris Xe, production build):

| | Raw | gzip |
|---|---|---|
| Main web bundle `index-*.js` | 713,993 B (704,448 before this work and the other uncommitted changes; this feature adds about 4.9 KB: shared background logic 1.4 KB, the new error-id entries and English strings about 3.2 KB, test hooks 0.3 KB) | 219,045 B |
| `@dmeet/effects` engine chunk (`src-*.js`) + the app's loader (`engine-*.js`) | 9,703 B + 1,874 B | 3,853 B + 1,049 B |
| Picker chunk (`BackgroundPicker-*.js`) | 5,445 B | 2,286 B |
| Worker (`worker-*.js`, includes tasks-vision) | 166,082 B | 49,837 B |
| WebAssembly loader | 336,913 B | 81,266 B |
| WebAssembly | 14,754,828 B | 4,174,212 B |
| Model | 250,177 B | 211,373 B |
| Six preset pictures (WebP, 1280×720) | 55,234 B in all; thumbnails are inlined | |
| SDK global `dmeet.global.js` | 52,123 B (45,725 before this feature) | 15,179 B |

In the browser test, blur cut the preview background's sharpness (Laplacian variance) from about 230 to about 5.

### Measurements (2026-12-14)

Chrome 159 (headless) on the same laptop (8 logical cores, Intel Iris Xe), dev server, a 1280×720 30 fps camera from a file (`--use-file-for-fake-video-capture`; Chrome's built-in fake camera only gives 20 fps). Each run: 10 s visible, 10 s hidden, 5 s visible again. "Per frame" is the worker's `stats()` time from frame in to frame out. "4 cores": every Chrome process pinned to 4 cores with Windows processor affinity (`navigator.hardwareConcurrency` still says 8, so the code didn't know). Numbers after the memory fix below:

| Tier, path | Ready (`prepare()`) | Visible: sent fps, p50 / p95 | Hidden: sent fps, p95 |
|---|---|---|---|
| full, insertable streams | 3.3 s, first frame 83 ms | 30, 18.6 / 21.9 ms | 29.9, 19.5 ms |
| full, insertable, 4 cores | 3.1 s | 30, 15.7 / 18.3 ms | 29.9, 18.2 ms |
| full, canvas fallback | 3.4 s, first frame 134 ms | 28.7, 15.9 / 19.2 ms | 29.3, 18.1 ms |
| lite (CPU), insertable | 0.6 s | 24 (the cap), 15.7 / 28 ms | 24.1, 24.6 ms |
| lite, insertable, 4 cores | 0.6 s | 23.9, 13.3 / 22.7 ms | 23.9, 23.7 ms |
| lite, canvas fallback | 0.6 s | 22.3, 12.8 / 25.3 ms | 22.5, 25.7 ms |

Runs vary by about ±3 ms between repeats (the 4-core runs came out faster than the 8-core ones). Both tiers keep the camera's rate (lite its 24 fps cap) on 4 cores. Lite's median is noisy because every 2nd frame skips segmentation. Hidden tab: the sent track keeps its rate on both paths. That's headless Chrome with another tab in front (`visibilityState` "hidden"); a minimised real window may be throttled harder, and that wasn't tested.

**Memory, and a bug it found.** In a real meeting (dev stack, the same camera), the test turned blur off and on 20 times and switched the camera 10 times, 4 rounds, then turned the effect off and waited 130 s. Chrome's private memory by process:

| | Page JS heap | Worker JS heap | Renderer | GPU process | Chrome total |
|---|---|---|---|---|---|
| Camera only, no effect | | | 129 MB | 129 MB | |
| Before the fix: blur on, warm | 12.7 MB | 3.6 MB | 206 MB | 892 MB | 1,187 MB |
| Before the fix: after 4 rounds | 13.4 MB | 3.8 MB | 222 MB | 1,128 MB | 1,437 MB |
| After the fix: blur on, warm | 12.5 MB | 3.6 MB | 213 MB | 198 MB | 499 MB |
| After the fix: after rounds 1 to 4 | 12.9 to 13.2 MB | 3.7 to 4.0 MB | 225 to 227 MB | 191 to 205 MB | 503 to 519 MB |
| After the fix: effect off, 130 s idle (worker ended) | 13.2 MB | | 143 MB | 116 MB | 372 MB |

Nothing grows that doesn't come back: the heaps are flat, and the renderer and GPU process return to the camera-only level once the idle worker ends.

The bug: with an effect on, Chrome's GPU process held about 1 GB more (full tier 1,124 MB, lite 712 MB). It reached that within 10 s and then stayed flat. Root cause, found by bisecting in the worker:

| Worker variant (full tier, GPU process after 20 s) | GPU process |
|---|---|
| Upload and composite only, no segmentation | 187 MB |
| `drawImage(VideoFrame)` into the 256×144 2D `OffscreenCanvas` each frame, MediaPipe not called | 1,086 MB |
| MediaPipe every frame on a still image, no per-frame `drawImage` | 188 MB (lite 150 MB) |
| The fix: shrink with WebGL, `readPixels`, MediaPipe on the `ImageData` | 196 MB (lite 147 MB) |

So drawing each camera `VideoFrame` into the worker's 2D canvas, the old downscale step, cost about 900 MB of GPU memory on its own. The fix (above) moved the shrink into the compositor's WebGL context, which already uploads the frame. The cost is a synchronous `readPixels` of 147 KB: the full tier's median went from 15.5 to 18.6 ms, still within a 33 ms frame, and the sent fps didn't change. A browser check confirmed the shrunk image isn't flipped (top, bottom and left strips of a test image land in place).

**Not measured:** Firefox isn't installed on this machine, and Safari doesn't run on Windows, so the canvas path ran only in Chrome with insertable streams switched off. A software GPU only runs effects with `allowSoftwareRenderer` (tests). Also not measured: other GPUs, and a real background window.
