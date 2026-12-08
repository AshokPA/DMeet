import { useEffect } from 'react';
import { useMeeting } from '@dmeet/react';
import { videoQualityFor } from '../lib/video-quality';

/**
 * Asks for the camera layer that fits a remote tile, so small tiles get small streams and save
 * bandwidth for everyone. The platform measures the tile (width in its own pixels). Skipped for your
 * own tile and while the tile shows no video; the server ignores it for people who send one size.
 */
export function useVideoQualityHint(participantId: string, widthPx: number, pixelRatio: number, enabled: boolean): void {
  const meeting = useMeeting();
  const quality = widthPx > 0 ? videoQualityFor(widthPx, pixelRatio) : null;
  useEffect(() => {
    if (!enabled || !quality || meeting.state !== 'joined') return;
    // A layout change can resize tiles many times in a row: ask once it settles.
    const timer = setTimeout(() => void meeting.setVideoQuality(participantId, quality).catch(() => undefined), 300);
    return () => clearTimeout(timer);
  }, [meeting, participantId, quality, enabled]);
}
