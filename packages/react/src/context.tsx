import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { DMeet, Meeting } from '@dmeet/core';
import { bindMeetingStore, createMeetingStore, type MeetingStore } from './store.js';

const DMeetContext = createContext<DMeet | null>(null);

/** Makes one DMeet client available to every hook below it. */
export function DMeetProvider({ client, children }: { client: DMeet; children: ReactNode }) {
  return <DMeetContext.Provider value={client}>{children}</DMeetContext.Provider>;
}

/** The DMeet client from <DMeetProvider>. */
export function useDMeet(): DMeet {
  const client = useContext(DMeetContext);
  if (!client) throw new Error('useDMeet must be used inside <DMeetProvider>.');
  return client;
}

interface MeetingContextValue {
  meeting: Meeting;
  store: MeetingStore;
}

const MeetingContext = createContext<MeetingContextValue | null>(null);

/**
 * Mirrors a Meeting into a store that the meeting hooks read. Pass a new
 * Meeting object to start over (e.g. to rejoin after the meeting ended).
 */
export function MeetingProvider({ meeting, children }: { meeting: Meeting; children: ReactNode }) {
  const value = useMemo(() => ({ meeting, store: createMeetingStore(meeting) }), [meeting]);
  // Subscribing in an effect keeps this correct under React StrictMode.
  useEffect(() => bindMeetingStore(value.meeting, value.store), [value]);
  return <MeetingContext.Provider value={value}>{children}</MeetingContext.Provider>;
}

/** @internal */
export function useMeetingContext(): MeetingContextValue {
  const value = useContext(MeetingContext);
  if (!value) throw new Error('Meeting hooks must be used inside <MeetingProvider>.');
  return value;
}
