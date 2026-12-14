import { MAX_EFFECT_IMAGE_BYTES, type DMeetError } from '@dmeet/core';
import { VIDEO_EFFECT_IMAGE_INVALID, VIDEO_EFFECT_IMAGE_TOO_LARGE } from '@dmeet/core/errors';
import { effectError } from './errors';

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Backgrounds are decoded at most this big: enough for a 1080p camera, and bounded GPU memory. */
export const MAX_IMAGE_WIDTH = 1920;
export const MAX_IMAGE_HEIGHT = 1080;
const THUMB_WIDTH = 320;
const THUMB_HEIGHT = 180;

/** Type and size checks for an image file, before anything decodes it. null when it's fine. */
export function checkImageFile(file: { type: string; size: number }, maxBytes = MAX_EFFECT_IMAGE_BYTES): DMeetError | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return effectError(VIDEO_EFFECT_IMAGE_INVALID, { cause: `type ${file.type || 'unknown'}` });
  if (file.size > maxBytes) return effectError(VIDEO_EFFECT_IMAGE_TOO_LARGE, { params: { maxMb: Math.round(maxBytes / (1024 * 1024)) } });
  if (file.size === 0) return effectError(VIDEO_EFFECT_IMAGE_INVALID, { cause: 'empty file' });
  return null;
}

/** The largest size within the limits, keeping the aspect ratio. */
export function fitWithin(width: number, height: number, maxW = MAX_IMAGE_WIDTH, maxH = MAX_IMAGE_HEIGHT): { width: number; height: number } {
  const scale = Math.min(1, maxW / width, maxH / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function decode(blob: Blob): Promise<ImageBitmap> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch (err) {
    throw effectError(VIDEO_EFFECT_IMAGE_INVALID, { cause: err });
  }
  const size = fitWithin(bitmap.width, bitmap.height);
  if (size.width === bitmap.width && size.height === bitmap.height) return bitmap;
  try {
    return await createImageBitmap(bitmap, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'high' });
  } finally {
    bitmap.close();
  }
}

/** Draws `bitmap` cropped to cover a `width`×`height` box, and encodes it as JPEG. */
async function encode(bitmap: ImageBitmap, width: number, height: number, quality: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw effectError(VIDEO_EFFECT_IMAGE_INVALID, { cause: 'no 2d canvas' });
  const scale = Math.max(width / bitmap.width, height / bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.drawImage(bitmap, (width - w) / 2, (height - h) / 2, w, h);
  return canvas.convertToBlob({ type: 'image/jpeg', quality });
}

/**
 * Reads an image someone picked as their background: checks the type and size, decodes it (only the
 * browser's decoder sees the original), downscales it to at most 1920×1080 and re-encodes it as JPEG,
 * which also drops EXIF and GPS data. Returns the image and a 320×180 thumbnail. Rejects with 30404/30405.
 */
export async function readImageFile(file: Blob, options: { maxBytes?: number } = {}): Promise<{ blob: Blob; thumbnail: Blob; width: number; height: number }> {
  const invalid = checkImageFile(file, options.maxBytes);
  if (invalid) throw invalid;
  const bitmap = await decode(file);
  try {
    const blob = await encode(bitmap, bitmap.width, bitmap.height, 0.88);
    const thumbnail = await encode(bitmap, THUMB_WIDTH, THUMB_HEIGHT, 0.8);
    return { blob, thumbnail, width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

/** A background source (URL or bytes) as a bitmap for the worker. Rejects with 30404 or 30405. */
export async function loadBackground(source: string | ArrayBuffer, maxBytes = MAX_EFFECT_IMAGE_BYTES): Promise<ImageBitmap> {
  let blob: Blob;
  if (typeof source === 'string') {
    let response: Response;
    try {
      response = await fetch(source);
    } catch (err) {
      throw effectError(VIDEO_EFFECT_IMAGE_INVALID, { cause: err });
    }
    if (!response.ok) throw effectError(VIDEO_EFFECT_IMAGE_INVALID, { cause: `HTTP ${response.status}` });
    blob = await response.blob();
  } else {
    blob = new Blob([source]);
  }
  if (blob.size > maxBytes) throw effectError(VIDEO_EFFECT_IMAGE_TOO_LARGE, { params: { maxMb: Math.round(maxBytes / (1024 * 1024)) } });
  return decode(blob);
}
