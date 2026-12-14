import { Mic, MicOff, Settings, Sparkles, Video, VideoOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Avatar, IconButton, Spinner, Typography } from '@/components/ui';
import { cn } from '@/lib/cn';
import { VideoView } from '../room/VideoView';

export interface PreviewTileProps {
  name: string;
  stream: MediaStream | null;
  starting: boolean;
  micEnabled: boolean;
  cameraEnabled: boolean;
  /** Mic input level 0–1, drawn around the mic button. */
  micLevel: number;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onOpenSettings: () => void;
  /** The background effect is starting (first use warms the engine up). */
  applyingEffect?: boolean;
  /** Shows the backgrounds button; it opens the picker. */
  onToggleEffects?: () => void;
  effectsOpen?: boolean;
}

/** Your camera preview with mic/camera toggles, before joining. */
export function PreviewTile(props: PreviewTileProps) {
  const { t } = useTranslation();
  const { name, stream, starting, micEnabled, cameraEnabled, micLevel, applyingEffect } = props;
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-3xl bg-tile text-tile-fg shadow-float" data-testid="preview">
      {cameraEnabled && stream ? (
        <VideoView stream={stream} muted mirror className="absolute inset-0" />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
          {starting && cameraEnabled ? <Spinner className="size-8 text-white" /> : <Avatar name={name || '?'} size="xl" />}
          <Typography variant="body-sm" tone="inverse" className="opacity-80">
            {!starting || !cameraEnabled ? t('prejoin.cameraOff') : applyingEffect ? t('effects.preparing') : t('prejoin.cameraStarting')}
          </Typography>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-3 bg-gradient-to-t from-black/60 to-transparent p-4 pt-12">
        <span className="relative inline-flex rounded-xl">
          {/* Mic level ring */}
          {micEnabled && (
            <span
              aria-hidden
              className="absolute -inset-1 rounded-[14px] border-2 border-success transition-opacity duration-100"
              style={{ opacity: Math.min(1, micLevel * 1.6) }}
            />
          )}
          <IconButton
            icon={micEnabled ? Mic : MicOff}
            label={micEnabled ? t('controls.micOn') : t('controls.micOff')}
            variant={micEnabled ? 'secondary' : 'danger'}
            size="lg"
            className={cn(micEnabled && 'bg-white/15 text-white hover:bg-white/25')}
            onClick={props.onToggleMic}
          />
        </span>
        <IconButton
          icon={cameraEnabled ? Video : VideoOff}
          label={cameraEnabled ? t('controls.camOn') : t('controls.camOff')}
          variant={cameraEnabled ? 'secondary' : 'danger'}
          size="lg"
          className={cn(cameraEnabled && 'bg-white/15 text-white hover:bg-white/25')}
          onClick={props.onToggleCamera}
        />
        {props.onToggleEffects && (
          <IconButton
            icon={Sparkles}
            label={t('controls.backgrounds')}
            variant={props.effectsOpen ? 'soft' : 'secondary'}
            size="lg"
            aria-pressed={!!props.effectsOpen}
            className={cn(!props.effectsOpen && 'bg-white/15 text-white hover:bg-white/25')}
            data-testid="effects-open"
            onClick={props.onToggleEffects}
          />
        )}
        <IconButton
          icon={Settings}
          label={t('common.settings')}
          variant="secondary"
          size="lg"
          className="bg-white/15 text-white hover:bg-white/25"
          onClick={props.onOpenSettings}
        />
      </div>
    </div>
  );
}
