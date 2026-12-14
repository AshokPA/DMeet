import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocalParticipant, useMeeting } from '@dmeet/react';
import { usePreferences } from '@dmeet/shared';
import { Avatar, Typography } from '@/components/ui';
import { VideoView } from '../components/room/VideoView';
import { LazyBackgroundPicker } from './LazyBackgroundPicker';
import { usePrepareVideoEffects, useResolvedBackground } from './use-video-effects';

/** In-call backgrounds: your own video as others see it, and the picker. */
export function BackgroundPanel() {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const local = useLocalParticipant();
  const choice = usePreferences((s) => s.videoEffect);
  const setChoice = usePreferences((s) => s.setVideoEffect);
  const background = useResolvedBackground();
  const prepare = usePrepareVideoEffects(true);
  // The meeting was joined with the saved choice: apply only changes made here.
  const applied = useRef(background.key);

  useEffect(() => {
    if (background.pending || background.key === applied.current) return;
    applied.current = background.key;
    // A failure turns the camera off and shows a toast (useMeetingNotifications), and resets the choice.
    meeting.setVideoEffect(background.effect).catch(() => undefined);
  }, [meeting, background]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5" data-testid="effects-panel">
      <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-2xl bg-tile text-tile-fg">
        {local?.hasVideo ? (
          <VideoView stream={local.stream} muted mirror className="absolute inset-0" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <Avatar name={local?.displayName || '?'} size="lg" />
            <Typography variant="body-sm" tone="inverse" className="opacity-80">
              {t('prejoin.cameraOff')}
            </Typography>
          </div>
        )}
      </div>
      <LazyBackgroundPicker value={choice} onChange={setChoice} preparing={prepare.isFetching} />
    </div>
  );
}
