import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { usePreferences } from '@dmeet/shared';

export interface VideoViewProps {
  stream: MediaStream | null;
  /** Never play this element's audio (your own camera / screen). */
  muted?: boolean;
  /** Mirror horizontally (your own camera, like a mirror). */
  mirror?: boolean;
  /** cover fills the tile; contain shows the whole frame (screen share). */
  fit?: 'cover' | 'contain';
  className?: string;
}

/** Plays a MediaStream. Remote audio plays through this element too, so keep it mounted even when hidden. */
export function VideoView({ stream, muted, mirror, fit = 'cover', className }: VideoViewProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const speakerId = usePreferences((s) => s.speakerId);

  useEffect(() => {
    const video = ref.current;
    if (video && video.srcObject !== stream) video.srcObject = stream;
  }, [stream]);

  useEffect(() => {
    const video = ref.current as (HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!muted && video?.setSinkId) void video.setSinkId(speakerId).catch(() => undefined);
  }, [speakerId, muted]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={cn('size-full', fit === 'cover' ? 'object-cover' : 'object-contain', mirror && '-scale-x-100', className)}
    />
  );
}
