import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useBlockedParticipants, useMeeting } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { useRunAction } from '@dmeet/shared';
import { Avatar, Button, Typography } from '@/components/ui';
import { cn } from '@/lib/cn';

/** People removed and kept out of this meeting, for hosts and co-hosts: each can be allowed back. */
export function BlockedList() {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const blocked = useBlockedParticipants();
  const run = useRunAction();
  const [open, setOpen] = useState(true);
  if (!blocked.length) return null;
  return (
    <section className="animate-enter space-y-2" data-testid="blocked-list">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-2 rounded-lg text-start">
        <Typography variant="overline">{t('people.removedList', { count: blocked.length })}</Typography>
        <ChevronDown aria-hidden className={cn('size-4 text-fg-subtle transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="space-y-1">
          {blocked.map((b) => (
            <li key={b.id} className="flex items-center gap-3 rounded-xl bg-surface-muted p-2.5" data-testid="blocked-row" data-participant={b.id}>
              <Avatar name={b.displayName} size="sm" />
              <Typography variant="body-sm" weight="medium" truncate className="min-w-0 flex-1">
                {b.displayName}
              </Typography>
              <Button size="sm" variant="ghost" data-testid="blocked-allow" onClick={() => void run(() => meeting.unblockParticipant(b.id))}>
                {t('people.letBackIn')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
