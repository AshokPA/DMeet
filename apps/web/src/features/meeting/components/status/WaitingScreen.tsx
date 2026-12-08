import { useMeeting } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { Avatar, Button, Spinner, Typography } from '@/components/ui';
import { usePreferences } from '@dmeet/shared';
import { StatusLayout } from './StatusLayout';

export function WaitingScreen() {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const name = usePreferences((s) => s.displayName);
  // Set by the SDK before the state turns to 'waiting'.
  const forHost = meeting.waitingReason === 'host-not-here';
  return (
    <StatusLayout>
      <div className="relative">
        <span className="absolute inset-0 animate-ping rounded-full bg-primary/20" />
        <Avatar name={name || '?'} size="xl" className="relative" />
      </div>
      <div className="space-y-2">
        <Typography variant="h2" data-testid="waiting-title">
          {forHost ? t('waitingHost.title') : t('waiting.title')}
        </Typography>
        <Typography variant="description">{forHost ? t('waitingHost.text') : t('waiting.text')}</Typography>
      </div>
      <Spinner className="size-6" label={t('waiting.title')} />
      <Button variant="outline" onClick={() => void meeting.leave()}>
        {t('waiting.cancel')}
      </Button>
    </StatusLayout>
  );
}
