import type { ChatMessage } from '@dmeet/core';
import { Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Typography } from '@/components/ui';
import { useFormat } from '@dmeet/shared';
import { cn } from '@/lib/cn';

export interface ChatMessageItemProps {
  message: ChatMessage;
  isOwn: boolean;
  /** Name of the private recipient, if any. */
  recipientName?: string;
  /** Same sender as the message before: hide the name line. */
  grouped?: boolean;
}

export function ChatMessageItem({ message, isOwn, recipientName, grouped }: ChatMessageItemProps) {
  const { t } = useTranslation();
  const { time } = useFormat();
  return (
    <li className={cn('flex flex-col gap-1', isOwn ? 'items-end' : 'items-start', grouped ? 'mt-1' : 'mt-4 first:mt-0')}>
      {!grouped && (
        <div className="flex items-baseline gap-2 px-1">
          <Typography variant="label">{isOwn ? t('common.you') : message.fromName}</Typography>
          <Typography variant="caption">{time(message.sentAt)}</Typography>
        </div>
      )}
      {message.toId && (
        <span className="inline-flex items-center gap-1 px-1 text-[11px] font-medium text-warning-soft-fg">
          <Lock className="size-3" aria-hidden />
          {t('chat.privateTo', { name: recipientName ?? t('common.someone') })}
        </span>
      )}
      <div
        className={cn(
          'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed',
          isOwn ? 'rounded-ee-md bg-primary text-primary-fg' : 'rounded-es-md bg-surface-muted text-fg',
        )}
      >
        {message.text}
      </div>
    </li>
  );
}
