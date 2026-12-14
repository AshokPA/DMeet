import { useRef } from 'react';
import { useMeeting, useMeetingEvent } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { useNotifier } from '../notify/notifier';
import { NO_BACKGROUND } from '../lib/background-effects';
import { usePreferences } from '../stores/preferences';
import { useRoomUi } from '../stores/room-ui';
import { useErrorDetails } from './use-error-details';
import { useRunAction } from './use-run-action';

/** Id of the "new message" notification: the newest replaces the previous one. */
export const CHAT_NOTIFICATION_ID = 'chat';
/** Id of the background effect failure notification: a repeat replaces it. */
export const VIDEO_EFFECT_NOTIFICATION_ID = 'video-effect';
/** Id of the "you can't unmute" notification: "Mute all" changes the features, then mutes, and only one notice shows. */
export const MIC_LOCKED_NOTIFICATION_ID = 'mic-locked';
/** Id of the "turn on your camera" prompt: a repeat ask replaces it instead of stacking. */
export const VIDEO_REQUEST_NOTIFICATION_ID = 'video-request';
/** Id of the "your chat is off / on again" notice: the newest replaces the previous one. */
export const CHAT_BLOCK_NOTIFICATION_ID = 'chat-block';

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

  useMeetingEvent('mutedByHost', ({ by }) => {
    if (meeting.canUnmute) return notifier.warning(t('notify.mutedByHost', { name: nameOf(by) }));
    // Hard mute: say why the mic stays off, and offer the way to ask to speak.
    const raised = meeting.local?.handRaised === true;
    notifier.warning(t('notify.mutedLocked', { name: nameOf(by) }), {
      id: MIC_LOCKED_NOTIFICATION_ID,
      duration: 10_000,
      ...(raised ? {} : { action: { label: t('controls.raiseHand'), onClick: () => void run(() => meeting.raiseHand()) } }),
    });
  });
  useMeetingEvent('screenShareStoppedByHost', ({ by, reason }) =>
    notifier.warning(reason === 'hosts-only' ? t('notify.shareHostsOnly') : t('notify.shareStoppedByHost', { name: nameOf(by) })),
  );
  // Participants hear about each switch a host flips; hosts made the change, so they don't need telling.
  useMeetingEvent('featuresChanged', ({ features, previous }) => {
    if (meeting.canModerate) return;
    if (features.chat !== previous.chat) notifier.info(t(features.chat ? 'notify.chatOn' : 'notify.chatOff'));
    if (features.reactions !== previous.reactions) notifier.info(t(features.reactions ? 'notify.reactionsOn' : 'notify.reactionsOff'));
    if (features.screenShare !== previous.screenShare) notifier.info(t(features.screenShare === 'hosts' ? 'notify.shareLimited' : 'notify.shareOpen'));
    if (features.selfUnmute !== previous.selfUnmute) {
      if (features.selfUnmute) notifier.info(t('notify.unmuteUnlocked'), { id: MIC_LOCKED_NOTIFICATION_ID });
      else notifier.warning(t('controls.micLocked'), { id: MIC_LOCKED_NOTIFICATION_ID });
    }
  });
  useMeetingEvent('videoStoppedByHost', ({ by }) => notifier.warning(t('notify.videoStoppedByHost', { name: nameOf(by) })));
  useMeetingEvent('unmuteRequested', ({ by }) =>
    notifier.info(t('notify.unmuteRequested', { name: nameOf(by) }), {
      duration: 10_000,
      action: { label: t('notify.unmute'), onClick: () => void run(() => meeting.setMicEnabled(true)) },
    }),
  );

  // Only the person chooses: the camera turns on from the action, never by itself.
  useMeetingEvent('videoRequested', ({ by }) =>
    notifier.info(t('notify.videoRequested', { name: nameOf(by) }), {
      id: VIDEO_REQUEST_NOTIFICATION_ID,
      duration: 10_000,
      action: { label: t('notify.turnOnCamera'), onClick: () => void run(() => meeting.setCameraEnabled(true)) },
    }),
  );
  useMeetingEvent('chatBlockChanged', ({ blocked, by }) => {
    if (blocked) notifier.warning(t('notify.chatBlocked', { name: nameOf(by) }), { id: CHAT_BLOCK_NOTIFICATION_ID });
    else notifier.info(t('notify.chatUnblocked'), { id: CHAT_BLOCK_NOTIFICATION_ID });
  });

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

  // The SDK has already turned the camera off (fail closed); say why. The saved choice goes too, so the
  // next meeting doesn't start with an effect that fails.
  useMeetingEvent('videoEffectError', (err) => {
    const { message, reference } = errorDetails(err);
    notifier.error(message, { reference, id: VIDEO_EFFECT_NOTIFICATION_ID });
    usePreferences.getState().setVideoEffect(NO_BACKGROUND);
  });
}
