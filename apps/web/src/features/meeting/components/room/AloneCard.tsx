import type { CSSProperties } from 'react';
import { Check, Link2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNotifier } from '@dmeet/shared';
import { useMeeting } from '@dmeet/react';
import { Button, Typography } from '@/components/ui';
import { useCopy } from '@/hooks/use-copy';
import { shareLink } from '@/lib/links';

/** Shown next to your tile while nobody else has joined. */
export function AloneCard({ style }: { style?: CSSProperties }) {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const meeting = useMeeting();
  const { copy, copied } = useCopy();
  return (
    <div style={style} className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-border-strong bg-surface p-6 text-center">
      <div className="space-y-1.5">
        <Typography variant="h4">{t('room.alone')}</Typography>
        <Typography variant="description">{t('room.aloneText')}</Typography>
      </div>
      <code className="max-w-full truncate rounded-lg bg-surface-muted px-3 py-1.5 text-sm text-fg-muted" dir="ltr">
        {shareLink(meeting.id)}
      </code>
      <Button
        variant="soft"
        startIcon={copied ? Check : Link2}
        onClick={() => void copy(shareLink(meeting.id)).then(() => notifier.success(t('notify.linkCopied')))}
      >
        {copied ? t('common.copied') : t('controls.copyLink')}
      </Button>
    </div>
  );
}
