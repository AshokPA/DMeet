import { useRef } from 'react';
import { useMeeting, useMeetingEvent } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { useNotifier } from '../notify/notifier';
import { useRoomUi } from '../stores/room-ui';
import { useErrorDetails } from './use-error-details';
import { useRunAction } from './use-run-action';

/** Id of the "new message" notification: the newest replaces the previous one. */
export const CHAT_NOTIFICATION_ID = 'chat';

/**
 * Turns meeting events into notifications, unread counts and floating reactions.
 * Same behavior on every platform; mount once in the call screen.
 */
export function useMeetingNotifications(): void {
  const { t } = useTranslation();
  const meeting = useMeeting();
  const notifier = useNotifier();
  const run = useRunAction();
  const errorDetails = useErrorDetails();
  const knownWaiting = useRef(new Set<string>());
  const wasSpotlighted = useRef(false);
  const nameOf = (p: { displayName: string } | null) => p?.displayName ?? t('common.aHost');

  useMeetingEvent('participantJoined', (p) => {
    if (meeting.state === 'joined') notifier.info(t('notify.joined', { name: p.displayName }));
  });

  useMeetingEvent('participantLeft', ({ participant, reason }) => {
    useRoomUi.getState().participantLeft(participant.id, reason);
    if (reason !== 'disconnected') notifier.info(t('notify.left', { name: participant.displayName }));
  });

  // Only the person spotlighted is told; for everyone else the big tile changing is the signal.
  useMeetingEvent('spotlightChanged', ({ participantIds }) => {
    const now = !!meeting.local && participantIds.includes(meeting.local.id);
    if (now && !wasSpotlighted.current) notifier.info(t('notify.youSpotlighted'));
    wasSpotlighted.current = now;
  });

  useMeetingEvent('chatMessage', (message) => {
    if (message.fromId === meeting.local?.id) return;
    const ui = useRoomUi.getState();
    if (ui.panel === 'chat') return;
    ui.addUnread();
    notifier.info(t('notify.message', { name: message.fromName, text: message.text }), {
      id: CHAT_NOTIFICATION_ID,
      action: { label: t('controls.chat'), onClick: () => useRoomUi.getState().togglePanel('chat') },
    });
  });

  useMeetingEvent('reaction', ({ participantId, emoji }) => useRoomUi.getState().addReaction(participantId, emoji));

  useMeetingEvent('mutedByHost', ({ by }) => notifier.warning(t('notify.mutedByHost', { name: nameOf(by) })));
  useMeetingEvent('videoStoppedByHost', ({ by }) => notifier.warning(t('notify.videoStoppedByHost', { name: nameOf(by) })));
  useMeetingEvent('unmuteRequested', ({ by }) =>
    notifier.info(t('notify.unmuteRequested', { name: nameOf(by) }), {
      duration: 10_000,
      action: { label: t('notify.unmute'), onClick: () => void run(() => meeting.setMicEnabled(true)) },
    }),
  );

  useMeetingEvent('waitingRoomUpdated', (waiting) => {
    const ids = new Set(waiting.map((w) => w.id));
    for (const w of waiting) {
      if (knownWaiting.current.has(w.id)) continue;
      notifier.info(t('notify.wantsToJoin', { name: w.displayName }), {
        id: `waiting-${w.id}`,
        duration: Infinity,
        action: { label: t('notify.admit'), onClick: () => void run(() => meeting.admit(w.id)) },
      });
    }
    // Admitted, denied or gave up: drop their prompt.
    for (const id of knownWaiting.current) if (!ids.has(id)) notifier.dismiss(`waiting-${id}`);
    knownWaiting.current = ids;
  });

  useMeetingEvent('mediaError', (err) => {
    const { message, reference } = errorDetails(err);
    notifier.error(message, { reference });
  });
}
