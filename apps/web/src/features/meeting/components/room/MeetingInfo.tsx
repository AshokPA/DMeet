import { Check, Copy, Lock } from 'lucide-react';
import { useMeeting, useMeetingInfo } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { useNotifier } from '@dmeet/shared';
import { IconButton, Typography } from '@/components/ui';
import { useCopy } from '@/hooks/use-copy';
import { useFormat } from '@dmeet/shared';
import { useNow } from '@dmeet/shared';
import { shareLink } from '@/lib/links';

/** Clock, meeting code (copy link) and lock state, at the start of the control bar. */
export function MeetingInfo() {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const meeting = useMeeting();
  const info = useMeetingInfo();
  const { time } = useFormat();
  const now = useNow();
  const { copy, copied } = useCopy();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Typography variant="title" className="tabular-nums">
        {time(now)}
      </Typography>
      <span aria-hidden className="h-4 w-px bg-border-strong" />
      <Typography variant="body-sm" tone="muted" truncate dir="ltr">
        {meeting.id}
      </Typography>
      <IconButton
        icon={copied ? Check : Copy}
        label={t('controls.copyLink')}
        size="sm"
        onClick={() => void copy(shareLink(meeting.id)).then(() => notifier.success(t('notify.linkCopied')))}
      />
      {info?.locked && (
        <span role="img" aria-label={t('room.locked')} title={t('room.locked')} className="text-warning">
          <Lock className="size-4" />
        </span>
      )}
    </div>
  );
}
