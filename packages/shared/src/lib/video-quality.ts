import type { VideoQuality } from '@dmeet/core';

/**
 * The camera layer that fills a tile: the smallest of the three simulcast sizes (quarter, half, full)
 * that is still about as wide as the tile in device pixels. A 1280-wide camera gives 320, 640 and 1280.
 */
export function videoQualityFor(widthCssPx: number, pixelRatio = 1): VideoQuality {
  const px = widthCssPx * Math.max(1, pixelRatio);
  if (px <= 400) return 'low';
  if (px <= 800) return 'medium';
  return 'high';
}
