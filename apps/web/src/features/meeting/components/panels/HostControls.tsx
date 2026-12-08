import { MicOff } from 'lucide-react';
import { useMeeting, useMeetingInfo } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { useNotifier } from '@dmeet/shared';
import { Button, Switch, Typography } from '@/components/ui';
import { useRunAction } from '@dmeet/shared';

/** Mute all, lock and waiting room: hosts and co-hosts only. */
export function HostControls() {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const meeting = useMeeting();
  const info = useMeetingInfo();
  const run = useRunAction();
  return (
    <section className="space-y-4 rounded-2xl bg-surface-muted p-4">
      <div className="flex items-center justify-between gap-3">
        <Typography variant="overline">{t('people.hostControls')}</Typography>
        <Button
          size="sm"
          variant="secondary"
          startIcon={MicOff}
          className="bg-surface hover:bg-surface-hover"
          onClick={() =>
            void run(async () => {
              await meeting.muteAll();
              notifier.success(t('people.mutedAll'));
            })
          }
        >
          {t('people.muteAll')}
        </Button>
      </div>
      <Switch
        label={t('people.lockMeeting')}
        description={t('people.lockMeetingHint')}
        checked={!!info?.locked}
        onCheckedChange={(on) => void run(() => (on ? meeting.lock() : meeting.unlock()))}
      />
      <Switch
        label={t('people.waitingRoom')}
        description={t('people.waitingRoomHint')}
        checked={!!info?.waitingRoomEnabled}
        onCheckedChange={(on) => void run(() => meeting.setWaitingRoomEnabled(on))}
      />
    </section>
  );
}
