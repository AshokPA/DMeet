import { memo, type CSSProperties } from 'react';
import { MonitorUp, ScreenShareOff } from 'lucide-react';
import { useMeeting, useParticipant } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useRunAction } from '@dmeet/shared';
import { TileMenu } from './TileMenu';
import { VideoView } from './VideoView';

export interface ScreenShareTileProps {
  participantId: string;
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** A shared screen. Your own share shows a "stop presenting" bar. The tile menu pins it. */
export const ScreenShareTile = memo(function ScreenShareTile({ participantId, compact, className, style }: ScreenShareTileProps) {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const run = useRunAction();
  const p = useParticipant(participantId);
  if (!p) return null;
  const label = p.isLocal ? t('room.yourScreen') : t('room.presenting', { name: p.displayName });

  return (
    <div
      style={style}
      data-testid="tile-screen"
      data-participant={p.id}
      className={cn('group relative overflow-hidden rounded-2xl bg-black text-tile-fg ring-1 ring-white/5', className)}
    >
      <VideoView stream={p.screenStream} muted={p.isLocal} fit="contain" className="absolute inset-0" />
      <div className="absolute end-2 top-2">
        <TileMenu participantId={p.id} source="screen" name={label} />
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 p-2.5">
        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-black/55 px-2 py-1 text-xs font-medium backdrop-blur-sm">
          <MonitorUp className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{label}</span>
        </span>
        {p.isLocal && !compact && (
          <Button size="sm" variant="danger" startIcon={ScreenShareOff} onClick={() => void run(() => meeting.stopScreenShare())}>
            {t('controls.stopPresenting')}
          </Button>
        )}
      </div>
    </div>
  );
});
