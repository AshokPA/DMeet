/**
 * @dmeet/effects: background blur and image backgrounds for the DMeet SDK in desktop browsers.
 * Segmentation runs on the device (MediaPipe's selfie segmenter, self-hosted) in a Worker, and frames
 * are composited with WebGL2. Nothing leaves the device but the processed camera track.
 */
export { createVideoEffects, type DMeetVideoEffects, type VideoEffectsOptions } from './engine';
export type { EngineAssets } from './protocol';
export { readImageFile, checkImageFile, IMAGE_TYPES, MAX_IMAGE_WIDTH, MAX_IMAGE_HEIGHT } from './image';
export { isSoftwareRenderer, chooseTier, isMobileBrowser } from './support';
export type { Tier } from './health';
