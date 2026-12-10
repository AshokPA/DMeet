import { Link } from '@tanstack/react-router';
import { CalendarX2, CircleSlash, SearchX, WifiOff, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { errorReference, useAuth } from '@dmeet/shared';
import { Button, buttonStyles, ErrorReference, Typography } from '@/components/ui';
import { StatusLayout } from './StatusLayout';

export type UnavailableReason = 'not-found' | 'ended' | 'cancelled' | 'unreachable';

const ICONS: Record<UnavailableReason, LucideIcon> = { 'not-found': SearchX, ended: CalendarX2, cancelled: CircleSlash, unreachable: WifiOff };

/** A meeting link that can't be joined: no such meeting, over, cancelled, or the API can't be reached. */
export function MeetingUnavailable({ reason, onRetry, error }: { reason: UnavailableReason; onRetry?: () => void; error?: unknown }) {
  const { t } = useTranslation();
  const signedIn = useAuth((s) => s.status === 'signed-in');
  const copy = {
    'not-found': { title: t('meeting.unavailable.notFoundTitle'), text: t('meeting.unavailable.notFoundText') },
    ended: { title: t('meeting.unavailable.endedTitle'), text: t('meeting.unavailable.endedText') },
    cancelled: { title: t('meeting.unavailable.cancelledTitle'), text: t('meeting.unavailable.cancelledText') },
    unreachable: { title: t('meeting.unavailable.unreachableTitle'), text: t('meeting.unavailable.unreachableText') },
  }[reason];
  const Icon = ICONS[reason];
  return (
    <StatusLayout>
      <span className="flex size-16 items-center justify-center rounded-3xl bg-primary-soft text-primary-soft-fg">
        <Icon className="size-8" aria-hidden />
      </span>
      <div className="space-y-2">
        <Typography variant="h2" as="h1" data-testid="unavailable-title" data-reason={reason}>
          {copy.title}
        </Typography>
        <Typography variant="description">{copy.text}</Typography>
        {/* "Can't reach DMeet" may be the API failing, not the network: support finds it by the ref. */}
        <ErrorReference reference={errorReference(error)} className="justify-center" />
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {onRetry && (
          <Button onClick={onRetry} data-testid="unavailable-retry">
            {t('meeting.unavailable.retry')}
          </Button>
        )}
        {signedIn && reason !== 'unreachable' && (
          <Link to="/new" className={buttonStyles({ variant: 'primary' })} data-testid="unavailable-start-new">
            {t('meeting.unavailable.startNew')}
          </Link>
        )}
        <Link to="/" className={buttonStyles({ variant: 'outline' })}>
          {t('meeting.unavailable.backHome')}
        </Link>
      </div>
    </StatusLayout>
  );
}
