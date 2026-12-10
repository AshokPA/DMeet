import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Meeting, MeetingEvents } from '@dmeet/core';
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

/** Your own media and permissions. */
export function useLocalMedia() {
  return useMeetingStoreShallow((s) => ({
    isMicEnabled: s.isMicEnabled,
    isCameraEnabled: s.isCameraEnabled,
    isScreenSharing: s.isScreenSharing,
    canModerate: s.canModerate,
    /** False when only hosts and co-hosts may share in this meeting and you aren't one (as meeting.canShareScreen). */
    canShareScreen: s.info?.features?.screenShare !== 'hosts' || s.canModerate,
  }));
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
