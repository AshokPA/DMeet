import { createStore, type StoreApi } from 'zustand/vanilla';
import type {
  BlockedParticipant,
  ChatMessage,
  DMeetError,
  EndReason,
  Meeting,
  MeetingInfo,
  MeetingState,
  Participant,
  Role,
  ServerCapability,
  VideoEffect,
  WaitingParticipant,
} from '@dmeet/core';

/**
 * An immutable snapshot of a participant. A new object is created whenever
 * anything about the participant changes, so React can compare by reference.
 */
export interface ParticipantView {
  id: string;
  displayName: string;
  isLocal: boolean;
  role: Role;
  isHost: boolean;
  canModerate: boolean;
  joinedAt: number;
  micMuted: boolean;
  cameraOff: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  /** Their connection dropped; they're expected back in place within a few seconds. */
  reconnecting: boolean;
  /** While self-unmute is off: a host asked them to unmute, so they may. */
  unmuteAllowed: boolean;
  /** A host or co-host turned off their chat (they can still read). */
  chatBlocked: boolean;
  speaking: boolean;
  /** True when there is live camera video to show. */
  hasVideo: boolean;
  /** Camera video (+ microphone audio for remote people). Changes identity when tracks change. */
  stream: MediaStream | null;
  /** Shared screen (+ its audio). null when not presenting. */
  screenStream: MediaStream | null;
}

export interface MeetingStoreState {
  meetingId: string;
  state: MeetingState;
  /** Set once the meeting is over for us. */
  endReason: EndReason | null;
  endError: DMeetError | null;
  info: MeetingInfo | null;
  localId: string | null;
  /** Everyone, keyed by id. */
  participants: Record<string, ParticipantView>;
  /** Ids: you first, then everyone else in join order. */
  order: string[];
  activeSpeakerId: string | null;
  messages: ChatMessage[];
  waitingRoom: WaitingParticipant[];
  /** Hosts and co-hosts: people removed and blocked from rejoining this session. */
  blocked: BlockedParticipant[];
  isMicEnabled: boolean;
  isCameraEnabled: boolean;
  isScreenSharing: boolean;
  canModerate: boolean;
  /** Your camera's background effect (`{ type: 'none' }` when off). */
  videoEffect: VideoEffect;
  /** Host actions the connected server understands (see meeting.supports). Refreshed on every (re)join. */
  capabilities: readonly ServerCapability[];
}

const NO_EFFECT: VideoEffect = { type: 'none' };
const NONE: readonly ServerCapability[] = [];

export type MeetingStore = StoreApi<MeetingStoreState>;

export function toParticipantView(p: Participant): ParticipantView {
  return {
    id: p.id,
    displayName: p.displayName,
    isLocal: p.isLocal,
    role: p.role,
    isHost: p.isHost,
    canModerate: p.canModerate,
    joinedAt: p.joinedAt,
    micMuted: p.micMuted,
    cameraOff: p.cameraOff,
    screenSharing: p.screenSharing,
    handRaised: p.handRaised,
    reconnecting: p.reconnecting,
    unmuteAllowed: p.unmuteAllowed,
    chatBlocked: p.chatBlocked === true, // SDKs before 0.3.0 don't have it
    speaking: p.speaking,
    hasVideo: !!p.videoTrack && !p.cameraOff,
    stream: p.stream,
    screenStream: p.screenStream,
  };
}

/** Everything the store mirrors, read fresh from the meeting. */
function snapshot(meeting: Meeting): Omit<MeetingStoreState, 'endReason' | 'endError'> {
  const participants: Record<string, ParticipantView> = {};
  const order: string[] = [];
  for (const p of meeting.allParticipants) {
    participants[p.id] = toParticipantView(p);
    order.push(p.id);
  }
  return {
    meetingId: meeting.id,
    state: meeting.state,
    info: meeting.info ? { ...meeting.info } : null,
    localId: meeting.local?.id ?? null,
    participants,
    order,
    activeSpeakerId: meeting.activeSpeaker?.id ?? null,
    messages: [...meeting.messages],
    waitingRoom: [...meeting.waitingRoom],
    blocked: [...meeting.blockedParticipants],
    isMicEnabled: meeting.isMicEnabled,
    isCameraEnabled: meeting.isCameraEnabled,
    isScreenSharing: meeting.isScreenSharing,
    canModerate: meeting.canModerate,
    // SDKs before 0.3.0 have no effects.
    videoEffect: meeting.videoEffect ?? NO_EFFECT,
    capabilities: meeting.capabilities ?? NONE,
  };
}

/** Creates a zustand store holding a snapshot of the meeting. Call bindMeetingStore() to keep it in sync. */
export function createMeetingStore(meeting: Meeting): MeetingStore {
  return createStore<MeetingStoreState>(() => ({ ...snapshot(meeting), endReason: null, endError: null }));
}

/**
 * Keeps a store in sync with the meeting's events. Returns a function that
 * stops listening. Usually <MeetingProvider> does this for you.
 */
export function bindMeetingStore(meeting: Meeting, store: MeetingStore): () => void {
  // Catch up on anything that happened before we started listening.
  store.setState(snapshot(meeting));

  /**
   * Participants changed in this tick, committed together in one setState (a microtask later): a bulk
   * change ("Mute all" for 499 people, a burst of speaking events) re-renders once, not once per person.
   */
  const pending = new Map<string, Participant>();
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    if (!pending.size) return;
    const changed = [...pending.values()];
    pending.clear();
    store.setState((s) => {
      const participants = { ...s.participants };
      let order = s.order;
      for (const p of changed) {
        participants[p.id] = toParticipantView(p);
        if (!order.includes(p.id)) order = meeting.allParticipants.map((x) => x.id);
      }
      return {
        participants,
        order,
        localId: meeting.local?.id ?? null,
        isMicEnabled: meeting.isMicEnabled,
        isCameraEnabled: meeting.isCameraEnabled,
        isScreenSharing: meeting.isScreenSharing,
        canModerate: meeting.canModerate,
      };
    });
  };
  /** Re-read one participant (batched), keeping every other snapshot object as it was. */
  const updateParticipant = (p: Participant) => {
    pending.set(p.id, p);
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(flush);
  };

  const offs = [
    meeting.on('stateChanged', () => {
      pending.clear(); // the snapshot reads everyone fresh
      store.setState(snapshot(meeting));
    }),
    meeting.on('ended', ({ reason, error }) => store.setState({ state: 'ended', endReason: reason, endError: error ?? null })),
    meeting.on('participantJoined', updateParticipant),
    meeting.on('participantUpdated', updateParticipant),
    meeting.on('participantLeft', ({ participant }) =>
      store.setState((s) => {
        pending.delete(participant.id);
        const { [participant.id]: _gone, ...participants } = s.participants;
        return {
          participants,
          order: s.order.filter((id) => id !== participant.id),
          activeSpeakerId: s.activeSpeakerId === participant.id ? null : s.activeSpeakerId,
        };
      }),
    ),
    meeting.on('activeSpeakerChanged', (p) => store.setState({ activeSpeakerId: p?.id ?? null })),
    meeting.on('meetingUpdated', (info) => store.setState({ info: { ...info } })),
    meeting.on('chatMessage', () => store.setState({ messages: [...meeting.messages] })),
    meeting.on('waitingRoomUpdated', (list) => store.setState({ waitingRoom: [...list] })),
    meeting.on('blockedParticipantsUpdated', (list) => store.setState({ blocked: [...list] })),
    meeting.on('videoEffectChanged', ({ effect }) => store.setState({ videoEffect: effect })),
  ];

  return () => {
    offs.forEach((off) => off());
    pending.clear();
  };
}
