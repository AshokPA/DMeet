import type { CSSProperties } from 'react';
import { MonitorUp, ScreenShareOff } from 'lucide-react';
import { useMeeting, type ParticipantView } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useRunAction } from '@dmeet/shared';
import { VideoView } from './VideoView';

export interface ScreenShareTileProps {
  participant: ParticipantView;
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** A shared screen. Your own share shows a "stop presenting" bar. */
export function ScreenShareTile({ participant: p, compact, className, style }: ScreenShareTileProps) {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const run = useRunAction();
  const label = p.isLocal ? t('room.yourScreen') : t('room.presenting', { name: p.displayName });

  return (
    <div style={style} data-testid="tile-screen" className={cn('relative overflow-hidden rounded-2xl bg-black text-tile-fg ring-1 ring-white/5', className)}>
      <VideoView stream={p.screenStream} muted={p.isLocal} fit="contain" className="absolute inset-0" />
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
}
