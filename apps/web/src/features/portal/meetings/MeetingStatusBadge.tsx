import { useTranslation } from 'react-i18next';
import type { MeetingDto } from '@dmeet/contracts';
import { Badge } from '@/components/ui';

const TONE = { live: 'success', scheduled: 'primary', ended: 'neutral', cancelled: 'danger' } as const;

export function MeetingStatusBadge({ status }: { status: MeetingDto['status'] }) {
  const { t } = useTranslation();
  return (
    <Badge tone={TONE[status]}>
      {status === 'live' && <span className="size-1.5 animate-live rounded-full bg-current" aria-hidden />}
      {t(`meetings.status.${status}`)}
    </Badge>
  );
}
