import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { MessagesSquare, SendHorizontal } from 'lucide-react';
import { useChatMessages, useLocalMedia, useMeeting, useMeetingStore, useParticipants } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { IconButton, Select, Typography } from '@/components/ui';
import { useNotifier } from '@dmeet/shared';
import { CHAT_NOTIFICATION_ID } from '@dmeet/shared';
import { useRunAction } from '@dmeet/shared';
import { ChatMessageItem } from './ChatMessageItem';

export function ChatPanel() {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const meeting = useMeeting();
  const run = useRunAction();
  const messages = useChatMessages();
  const localId = useMeetingStore((s) => s.localId);
  const others = useParticipants().filter((p) => !p.isLocal);
  const { canChat, chatBlocked } = useLocalMedia();
  const [text, setText] = useState('');
  const [toId, setToId] = useState('');
  const listRef = useRef<HTMLOListElement>(null);
  const nameOf = (id: string) => (id === localId ? t('common.you') : meeting.getParticipant(id)?.displayName);

  // Reading the chat: the 'new message' toast is no longer needed.
  useEffect(() => {
    notifier.dismiss(CHAT_NOTIFICATION_ID);
  }, [messages.length, notifier]);

  // Recipient left: back to everyone.
  useEffect(() => {
    if (toId && !others.some((p) => p.id === toId)) setToId('');
  }, [others, toId]);

  // Stick to the newest message.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, notifier]);

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText('');
    void run(() => meeting.sendMessage(value, { toId: toId || undefined }));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  return (
    <>
      {messages.length ? (
        <ol ref={listRef} className="scrollbar-thin flex-1 overflow-y-auto px-4 pb-4" aria-live="polite">
          {messages.map((m, i) => (
            <ChatMessageItem
              key={m.id}
              message={m}
              isOwn={m.fromId === localId}
              recipientName={m.toId ? nameOf(m.toId) : undefined}
              grouped={i > 0 && messages[i - 1]?.fromId === m.fromId && !m.toId && !messages[i - 1]?.toId}
            />
          ))}
        </ol>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary-soft-fg">
            <MessagesSquare className="size-7" aria-hidden />
          </span>
          <Typography variant="description" align="center">
            {t('chat.empty')}
          </Typography>
        </div>
      )}

      {!canChat ? (
        <div className="border-t border-border p-3">
          <Typography variant="caption" as="p" className="rounded-2xl bg-surface-muted px-4 py-3" data-testid="chat-off-notice" data-reason={chatBlocked ? 'blocked' : 'meeting'}>
            {t(chatBlocked ? 'chat.blockedNotice' : 'chat.offNotice')}
          </Typography>
        </div>
      ) : (
        <form onSubmit={send} className="space-y-2 border-t border-border p-3">
          <Select
            label={t('chat.to')}
            hideLabel
            value={toId}
            onValueChange={setToId}
            className="h-9 rounded-lg text-xs"
            options={[{ value: '', label: t('chat.everyone') }, ...others.map((p) => ({ value: p.id, label: t('chat.privateOption', { name: p.displayName }) }))]}
          />
          <div className="flex items-end gap-2 rounded-2xl bg-surface-muted p-1.5 ps-3 focus-within:ring-2 focus-within:ring-primary/30">
            <textarea
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t('chat.placeholder')}
              aria-label={t('chat.placeholder')}
              maxLength={2000}
              data-testid="chat-input"
              className="field-sizing-content max-h-32 min-h-9 flex-1 resize-none bg-transparent py-2 text-sm text-fg placeholder:text-fg-subtle focus:outline-none"
            />
            <IconButton type="submit" icon={SendHorizontal} label={t('chat.send')} variant="primary" size="sm" className="size-9" flipInRtl disabled={!text.trim()} />
          </div>
        </form>
      )}
    </>
  );
}
