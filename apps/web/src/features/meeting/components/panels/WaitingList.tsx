import { useMeeting, useWaitingRoom } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { Avatar, Button, Typography } from '@/components/ui';
import { useRunAction } from '@dmeet/shared';

/** People asking to join, for hosts and co-hosts. */
export function WaitingList() {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const waiting = useWaitingRoom();
  const run = useRunAction();
  if (!waiting.length) return null;
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <Typography variant="overline">{t('people.waiting', { count: waiting.length })}</Typography>
        {waiting.length > 1 && (
          <Button size="sm" variant="link" onClick={() => void run(() => meeting.admitAll())}>
            {t('people.admitAll')}
          </Button>
        )}
      </div>
      <ul className="space-y-1">
        {waiting.map((w) => (
          <li key={w.id} className="flex items-center gap-3 rounded-xl bg-warning/10 p-2.5">
            <Avatar name={w.displayName} size="sm" />
            <Typography variant="body-sm" weight="medium" truncate className="min-w-0 flex-1">
              {w.displayName}
            </Typography>
            <Button size="sm" variant="ghost" onClick={() => void run(() => meeting.deny(w.id))}>
              {t('people.deny')}
            </Button>
            <Button size="sm" variant="soft" onClick={() => void run(() => meeting.admit(w.id))}>
              {t('people.admit')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
