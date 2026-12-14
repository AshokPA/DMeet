import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import {
  mayChat,
  mayReact,
  mayShareScreen,
  mayUnmute,
  resolveFeatures,
  type BlockedParticipant,
  type Meeting,
  type MeetingEvents,
  type MeetingFeatures,
  type ServerCapability,
} from '@dmeet/core';
import { useMeetingContext } from './context.js';
import type { MeetingStoreState, ParticipantView } from './store.js';

/** The Meeting object: call its methods for actions (setMicEnabled, sendMessage, muteAll…). */
export function useMeeting(): Meeting {
  return useMeetingContext().meeting;
}

/** Select anything from the meeting store. Re-renders only when the selected value changes. */
export function useMeetingStore<T>(selector: (state: MeetingStoreState) => T): T {
  return useStore(useMeetingContext().store, selector);
}

/** Like useMeetingStore, for selectors that build a new array or object (compared shallowly). */
export function useMeetingStoreShallow<T>(selector: (state: MeetingStoreState) => T): T {
  return useStore(useMeetingContext().store, useShallow(selector));
}

/** Your camera's background effect: `{ type: 'none' }`, a blur or an image (see meeting.setVideoEffect). */
export const useVideoEffect = () => useMeetingStore((s) => s.videoEffect);

/** 'idle' | 'connecting' | 'waiting' | 'joined' | 'reconnecting' | 'ended' */
export const useMeetingState = () => useMeetingStore((s) => s.state);

export const useMeetingInfo = () => useMeetingStore((s) => s.info);

/** You first, then everyone else in join order. */
export function useParticipants(): ParticipantView[] {
  return useMeetingStoreShallow((s) => s.order.map((id) => s.participants[id]).filter((p) => p !== undefined));
}

export function useParticipant(id: string | null | undefined): ParticipantView | null {
  return useMeetingStore((s) => (id ? (s.participants[id] ?? null) : null));
}

export function useLocalParticipant(): ParticipantView | null {
  return useMeetingStore((s) => (s.localId ? (s.participants[s.localId] ?? null) : null));
}

export function useActiveSpeaker(): ParticipantView | null {
  return useMeetingStore((s) => (s.activeSpeakerId ? (s.participants[s.activeSpeakerId] ?? null) : null));
}

const NOBODY: readonly string[] = [];

/** The spotlighted people who are in the meeting right now, oldest first (someone reconnecting is left out). */
export function selectSpotlight(s: MeetingStoreState): ParticipantView[] {
  return (s.info?.spotlight ?? NOBODY).map((id) => s.participants[id]).filter((p): p is ParticipantView => p !== undefined);
}

/** Who a host or co-host spotlighted for everyone (see meeting.spotlight). Empty when nobody is. */
export function useSpotlight(): ParticipantView[] {
  return useMeetingStoreShallow(selectSpotlight);
}

export const useChatMessages = () => useMeetingStore((s) => s.messages);

/** Hosts and co-hosts: people waiting to be admitted. */
export const useWaitingRoom = () => useMeetingStore((s) => s.waitingRoom);

/** Hosts and co-hosts: people removed and blocked from rejoining this session. */
export const useBlockedParticipants = (): BlockedParticipant[] => useMeetingStore((s) => s.blocked);

/** What participants may do right now (chat, reactions, screen share, self-unmute), with defaults for older servers. */
export function useMeetingFeatures(): Required<MeetingFeatures> {
  return useMeetingStoreShallow((s) => resolveFeatures(s.info?.features));
}

/** How many hands are up. A number, so it re-renders only when the count changes. */
export function selectRaisedHandCount(s: MeetingStoreState): number {
  let count = 0;
  for (const id of s.order) if (s.participants[id]?.handRaised) count++;
  return count;
}
export const useRaisedHandCount = (): number => useMeetingStore(selectRaisedHandCount);

/** Your own media and permissions (the same rules as meeting.canUnmute, canChat, canReact and canShareScreen). */
export function selectLocalMedia(s: MeetingStoreState) {
  const local = s.localId ? s.participants[s.localId] : undefined;
  const role = local?.role ?? 'participant';
  const features = s.info?.features;
  return {
    isMicEnabled: s.isMicEnabled,
    isCameraEnabled: s.isCameraEnabled,
    isScreenSharing: s.isScreenSharing,
    canModerate: s.canModerate,
    /** False when only hosts and co-hosts may share in this meeting and you aren't one. */
    canShareScreen: s.canModerate || mayShareScreen(role, features),
    /** False while a host turned off self-unmute and hasn't asked you to speak. */
    canUnmute: s.canModerate || mayUnmute(role, features, local?.unmuteAllowed),
    /** False when a host turned chat off for participants, or for you. */
    canChat: s.canModerate || mayChat(role, features, local?.chatBlocked),
    /** A host or co-host turned off your chat (you can still read): lets the composer say why. */
    chatBlocked: !s.canModerate && !!local?.chatBlocked,
    /** False when a host turned reactions off for participants. */
    canReact: s.canModerate || mayReact(role, features),
  };
}

export function useLocalMedia() {
  return useMeetingStoreShallow(selectLocalMedia);
}

/** Whether the connected server understands a host action ('request-video', 'chat-block'): hide it when false. */
export function useServerSupports(capability: ServerCapability): boolean {
  return useMeetingStore((s) => s.capabilities.includes(capability));
}

/**
 * Listen to a meeting event for as long as the component is mounted.
 * The handler can change between renders without re-subscribing.
 */
export function useMeetingEvent<E extends keyof MeetingEvents>(event: E, handler: (payload: MeetingEvents[E]) => void): void {
  const meeting = useMeeting();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => meeting.on(event, (payload) => ref.current(payload)), [meeting, event]);
}
