import { memo, useRef, type CSSProperties } from 'react';
import { Hand, MicOff, Pin, Spotlight, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMeetingStore, useParticipant } from '@dmeet/react';
import { useRoomUi, useVideoQualityHint } from '@dmeet/shared';
import { Avatar } from '@/components/ui';
import { useElementSize } from '@/hooks/use-element-size';
import { cn } from '@/lib/cn';
import { AudioBars } from './AudioBars';
import { FloatingReactions } from './FloatingReactions';
import { TileMenu } from './TileMenu';
import { VideoView } from './VideoView';

export interface ParticipantTileProps {
  participantId: string;
  /** Smaller avatar and label (filmstrip). */
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
}

const badge = 'flex size-8 animate-pop-in items-center justify-center rounded-full shadow-float';

/**
 * One person's camera tile: video or avatar, name, mic and hand state, speaking ring, reactions, pin and
 * spotlight badges, and the tile menu. Reads its own participant, so a speaking ring re-renders only this tile.
 */
export const ParticipantTile = memo(function ParticipantTile({ participantId, compact, className, style }: ParticipantTileProps) {
  const { t } = useTranslation();
  const p = useParticipant(participantId);
  const pinned = useRoomUi((s) => s.pins.some((x) => x.participantId === participantId && x.source === 'camera'));
  const spotlighted = useMeetingStore((s) => !!s.info?.spotlight?.includes(participantId));
  const ref = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(ref);
  // With simulcast on, a small tile receives a small stream and the big tile a large one.
  useVideoQualityHint(participantId, width, window.devicePixelRatio, !!p && !p.isLocal && p.hasVideo);
  if (!p) return null;

  const speaking = p.speaking && !p.micMuted;
  const name = p.isLocal ? t('common.youSuffix', { name: p.displayName }) : p.displayName;

  return (
    <div
      ref={ref}
      style={style}
      data-participant={p.id}
      data-testid={p.isLocal ? 'tile-local' : 'tile-remote'}
      className={cn('group relative isolate overflow-hidden rounded-2xl bg-tile text-tile-fg ring-1 ring-white/5', className)}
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
            {/* Filmstrip tiles are small: the icon, with the words for screen readers. */}
            <span className={cn(compact && 'sr-only')}>{t('room.participantReconnecting')}</span>
          </span>
        </div>
      )}

      <div className={cn('absolute start-3 top-3 flex gap-1.5', compact && 'start-2 top-2 scale-90')}>
        {p.handRaised && (
          <span role="img" aria-label={t('room.handRaised')} className={cn(badge, 'bg-warning text-black')}>
            <Hand className="size-[18px]" />
          </span>
        )}
        {spotlighted && (
          <span role="img" aria-label={t('room.spotlighted')} data-testid="badge-spotlighted" className={cn(badge, 'bg-accent text-black')}>
            <Spotlight className="size-4" />
          </span>
        )}
        {pinned && (
          <span role="img" aria-label={t('room.pinned')} data-testid="badge-pinned" className={cn(badge, 'bg-black/55 text-tile-fg backdrop-blur-sm')}>
            <Pin className="size-4" />
          </span>
        )}
      </div>

      <div className="absolute end-2 top-2">
        <TileMenu participantId={p.id} source="camera" name={p.displayName} />
      </div>

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/60 to-transparent p-2.5 pt-8">
        <span className={cn('inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-black/40 px-2 py-1 font-medium backdrop-blur-sm', compact ? 'text-[11px]' : 'text-xs')}>
          {p.micMuted ? <MicOff aria-label={t('room.muted')} className="size-3.5 shrink-0 text-danger" /> : speaking && <AudioBars className="shrink-0 text-primary-soft-fg" />}
          <span className="truncate">{name}</span>
        </span>
      </div>

      {/* The speaking ring is drawn inside the tile: a ring outside it is cut off wherever the tile sits in a
          scrolling container (the speaker-view filmstrip) or touches the stage's edge. */}
      <span
        aria-hidden
        data-testid={speaking ? 'speaking-ring' : undefined}
        className={cn(
          'pointer-events-none absolute inset-0 z-10 rounded-[inherit] ring-[3px] ring-inset ring-primary transition-opacity duration-200',
          'shadow-[inset_0_0_0_5px_color-mix(in_oklab,var(--primary)_30%,transparent)]',
          speaking ? 'opacity-100' : 'opacity-0',
        )}
      />
      <FloatingReactions participantId={p.id} />
    </div>
  );
});
