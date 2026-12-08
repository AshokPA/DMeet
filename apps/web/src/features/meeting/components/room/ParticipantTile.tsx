import { useRef, type CSSProperties } from 'react';
import { Hand, MicOff, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParticipantView } from '@dmeet/react';
import { useVideoQualityHint } from '@dmeet/shared';
import { Avatar } from '@/components/ui';
import { useElementSize } from '@/hooks/use-element-size';
import { cn } from '@/lib/cn';
import { AudioBars } from './AudioBars';
import { FloatingReactions } from './FloatingReactions';
import { VideoView } from './VideoView';

export interface ParticipantTileProps {
  participant: ParticipantView;
  /** Smaller avatar and label (filmstrip). */
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** One person's camera tile: video or avatar, name, mic and hand state, speaking ring, reactions. */
export function ParticipantTile({ participant: p, compact, className, style }: ParticipantTileProps) {
  const { t } = useTranslation();
  const speaking = p.speaking && !p.micMuted;
  const name = p.isLocal ? t('common.youSuffix', { name: p.displayName }) : p.displayName;
  const ref = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(ref);
  // With simulcast on, a small tile receives a small stream.
  useVideoQualityHint(p.id, width, window.devicePixelRatio, !p.isLocal && p.hasVideo);

  return (
    <div
      ref={ref}
      style={style}
      data-participant={p.id}
      data-testid={p.isLocal ? 'tile-local' : 'tile-remote'}
      className={cn(
        'group relative isolate overflow-hidden rounded-2xl bg-tile text-tile-fg transition-shadow duration-200',
        speaking ? 'ring-[3px] ring-primary shadow-[0_0_0_6px_color-mix(in_oklab,var(--primary)_25%,transparent)]' : 'ring-1 ring-white/5',
        className,
      )}
    >
      {/* Video only: everyone's microphone plays through <RemoteAudio>, so it works with the camera off. */}
      <VideoView stream={p.stream} muted mirror={p.isLocal} className={cn('absolute inset-0', !p.hasVideo && 'opacity-0')} />

      {!p.hasVideo && (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-white/[0.03] to-transparent">
          <Avatar name={p.displayName} size={compact ? 'md' : 'xl'} className={cn(speaking && 'animate-pulse')} />
        </div>
      )}

      {/* Their connection dropped: their video is frozen until they're back (usually a few seconds). */}
      {p.reconnecting && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50" data-testid="tile-reconnecting">
          <span role="status" className="inline-flex items-center gap-1.5 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-medium backdrop-blur-sm">
            <WifiOff aria-hidden className="size-3.5" />
            {t('room.participantReconnecting')}
          </span>
        </div>
      )}

      {p.handRaised && (
        <span
          role="img"
          aria-label={t('room.handRaised')}
          className="absolute start-3 top-3 flex size-8 animate-pop-in items-center justify-center rounded-full bg-warning text-black shadow-float"
        >
          <Hand className="size-[18px]" />
        </span>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/60 to-transparent p-2.5 pt-8">
        <span className={cn('inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-black/40 px-2 py-1 font-medium backdrop-blur-sm', compact ? 'text-[11px]' : 'text-xs')}>
          {p.micMuted ? <MicOff aria-label={t('room.muted')} className="size-3.5 shrink-0 text-danger" /> : speaking && <AudioBars className="shrink-0 text-primary-soft-fg" />}
          <span className="truncate">{name}</span>
        </span>
      </div>

      <FloatingReactions participantId={p.id} />
    </div>
  );
}
