import type { VideoEffect } from '@dmeet/core';

/** DMeet's own background pictures. Each platform maps an id to its image file. */
export const BACKGROUND_PRESETS = [
  { id: 'lagoon', altKey: 'effects.presets.lagoon' },
  { id: 'coral', altKey: 'effects.presets.coral' },
  { id: 'dusk', altKey: 'effects.presets.dusk' },
  { id: 'paper', altKey: 'effects.presets.paper' },
  { id: 'canopy', altKey: 'effects.presets.canopy' },
  { id: 'studio', altKey: 'effects.presets.studio' },
] as const;

export type PresetId = (typeof BACKGROUND_PRESETS)[number]['id'];

/** The background someone chose, kept per device (preferences). Uploaded images stay on the device; only their id is here. */
export type BackgroundChoice = { kind: 'none' } | { kind: 'blur'; level: 'soft' | 'full' } | { kind: 'preset'; id: PresetId } | { kind: 'upload'; id: string };

export const NO_BACKGROUND: BackgroundChoice = { kind: 'none' };

/** Uploads: Zoom's 15 MB cap, and at most 10 kept on a device. */
export const UPLOAD_LIMITS = { maxBytes: 15 * 1024 * 1024, maxMb: 15, maxStored: 10, types: ['image/jpeg', 'image/png', 'image/webp'] } as const;

/** Blur strengths for the two levels the app offers (the SDK takes any value from 0 to 1). */
export const BLUR_STRENGTH = { soft: 0.5, full: 1 } as const;

export type UploadProblem = 'effects.uploadType' | 'effects.uploadTooLarge' | 'effects.uploadLimit';

/** Why a picked file can't be added (an i18n key; its values come from UPLOAD_LIMITS), or null when it can. */
export function checkBackgroundUpload(file: { type: string; size: number; stored: number }): UploadProblem | null {
  if (file.stored >= UPLOAD_LIMITS.maxStored) return 'effects.uploadLimit';
  if (!(UPLOAD_LIMITS.types as readonly string[]).includes(file.type)) return 'effects.uploadType';
  if (file.size > UPLOAD_LIMITS.maxBytes) return 'effects.uploadTooLarge';
  return null;
}

/** A stable key for a choice, for comparing choices and for UI ids ('none', 'blur-soft', 'preset-lagoon', 'upload-<id>'). */
export function backgroundKey(choice: BackgroundChoice): string {
  switch (choice.kind) {
    case 'none':
      return 'none';
    case 'blur':
      return `blur-${choice.level}`;
    case 'preset':
      return `preset-${choice.id}`;
    case 'upload':
      return `upload-${choice.id}`;
  }
}

/**
 * Finds an image for a choice: a URL the platform can load, or the image bytes (uploads on the web, so
 * no blob: fetch is needed under the page's CSP); null when it's gone (an upload was cleared).
 */
export interface BackgroundImages {
  preset: (id: PresetId) => string | null;
  upload: (id: string) => string | ArrayBuffer | null;
}

/**
 * The SDK effect for a choice. A picture that's no longer there gives no effect, with `unavailable` set,
 * so the app can say so before joining.
 */
export function toVideoEffect(choice: BackgroundChoice, images: BackgroundImages): { effect: VideoEffect; unavailable: boolean } {
  switch (choice.kind) {
    case 'none':
      return { effect: { type: 'none' }, unavailable: false };
    case 'blur':
      return { effect: { type: 'background-blur', strength: BLUR_STRENGTH[choice.level] }, unavailable: false };
    case 'preset':
    case 'upload': {
      const source = choice.kind === 'preset' ? images.preset(choice.id) : images.upload(choice.id);
      return source ? { effect: { type: 'background-image', source }, unavailable: false } : { effect: { type: 'none' }, unavailable: true };
    }
  }
}

/** Reads saved data defensively: anything unknown (an older or edited value) is no background. */
export function parseBackgroundChoice(value: unknown): BackgroundChoice {
  const v = (value ?? {}) as { kind?: unknown; level?: unknown; id?: unknown };
  if (v.kind === 'blur' && (v.level === 'soft' || v.level === 'full')) return { kind: 'blur', level: v.level };
  if (v.kind === 'preset' && BACKGROUND_PRESETS.some((p) => p.id === v.id)) return { kind: 'preset', id: v.id as PresetId };
  if (v.kind === 'upload' && typeof v.id === 'string' && v.id.length > 0 && v.id.length <= 64) return { kind: 'upload', id: v.id };
  return NO_BACKGROUND;
}
