/**
 * DMeet signaling protocol, version 1.
 *
 * Shared by the SDK (@dmeet/core) and the DMeet server, so both sides agree on
 * every message. Messages are JSON over one WebSocket that uses the subprotocol
 * {@link PROTOCOL}.
 *
 * - The client sends a {@link RequestMessage}; the server answers with a {@link ResponseMessage}.
 * - The server pushes {@link EventMessage}s at any time.
 */

export const PROTOCOL = 'dmeet.v1';

// ------------------------------------------------------------------ models

export type Role = 'host' | 'cohost' | 'participant';

/** Where a media track comes from. */
export type TrackSource = 'microphone' | 'camera' | 'screen' | 'screen-audio';

export type TrackKind = 'audio' | 'video';

/** A track a participant publishes. `mid` identifies it in the publisher's SDP. */
export interface PublishedStream {
  mid: string;
  kind: TrackKind;
  source: TrackSource;
}

export interface ParticipantInfo {
  id: string;
  displayName: string;
  role: Role;
  /** Unix time in milliseconds. */
  joinedAt: number;
  micMuted: boolean;
  cameraOff: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  /**
   * Their connection dropped (for example when their phone moved from Wi-Fi to mobile data). Their seat
   * and media are kept for a short while (30 seconds by default), so they can come back in place.
   */
  reconnecting: boolean;
  streams: PublishedStream[];
}

export interface MeetingInfo {
  id: string;
  title: string;
  locked: boolean;
  waitingRoomEnabled: boolean;
  /** Unix time in milliseconds. */
  startedAt: number;
  /** What participants may use. Company meetings set these; open meetings allow everything. */
  features?: MeetingFeatures;
  /**
   * Participant ids a host or co-host spotlighted for everyone, oldest first (at most 1 today; more later).
   * Can name someone whose connection dropped: show them again when they're back. Absent from older
   * servers: treat as [] (and don't offer spotlight there).
   */
  spotlight?: string[];
}

export interface MeetingFeatures {
  chat: boolean;
  reactions: boolean;
  /** Who can share their screen. */
  screenShare: 'everyone' | 'hosts';
}

export interface ChatMessage {
  id: string;
  fromId: string;
  fromName: string;
  text: string;
  /** Recipient id for a private message; null for everyone. */
  toId: string | null;
  /** Unix time in milliseconds. */
  sentAt: number;
}

export interface WaitingParticipant {
  id: string;
  displayName: string;
  /** Unix time in milliseconds. */
  requestedAt: number;
}

/** One track inside the subscriber connection. `mid` identifies it in the subscriber's SDP. */
export interface SubscribedStream {
  mid: string;
  participantId: string;
  kind: TrackKind;
  source: TrackSource;
  active: boolean;
}

export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface IceCandidate {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export interface JoinedResult {
  status: 'joined';
  self: ParticipantInfo;
  meeting: MeetingInfo;
  participants: ParticipantInfo[];
  messages: ChatMessage[];
  /** People waiting to be admitted; only filled for hosts and co-hosts. */
  waiting: WaitingParticipant[];
  /** Lets the client rejoin as the same participant after a dropped connection. */
  resumeToken: string;
  /** STUN/TURN servers the client should use. */
  iceServers: IceServer[];
  /**
   * Rejoined with keepMedia and the server kept your media too: keep your connections and restart ICE
   * on them (publish with a new offer, and restart-ice). False: create new connections.
   */
  mediaKept: boolean;
}

/** Which camera layer a viewer receives from someone who sends simulcast. */
export type VideoQuality = 'low' | 'medium' | 'high';

export interface WaitingResult {
  status: 'waiting';
  /** 'lobby': a host must admit you. 'host-not-here': you'll be let in when a host joins. */
  reason?: 'lobby' | 'host-not-here';
}

export type JoinResult = JoinedResult | WaitingResult;

// ------------------------------------------------------------------ errors

export type ErrorCode =
  | 'invalid-request'
  | 'not-joined'
  | 'already-joined'
  | 'forbidden'
  | 'not-found'
  | 'meeting-locked'
  /** The meeting is over: the host ended it, its link ended with it, or it was cancelled. */
  | 'meeting-ended'
  /** No meeting has this code: it was never created in DMeet, or its link was replaced. Like Daily's `no-room`. */
  | 'meeting-not-found'
  /** The server can't check this meeting right now (its meeting store is unreachable). Try again shortly. */
  | 'service-unavailable'
  | 'denied'
  | 'media-server-error'
  /** This meeting needs a join ticket (sign-in, company only, or a passcode): get one from the DMeet API. */
  | 'ticket-required'
  /** The ticket is invalid, expired, or for another meeting. */
  | 'ticket-invalid'
  | 'meeting-full'
  /** Too many requests from this connection: slow down. Flooding gets the connection closed (code 1008). */
  | 'rate-limited'
  | 'internal-error';

export interface ProtocolError {
  /** The older string code for the cause. Unchanged, so existing apps keep working. */
  code: ErrorCode;
  /** Developer text in English, fixed per error id (with its params filled in). Apps show their own translation of `errorId`. */
  message: string;
  /** Five-digit DMeet error id (see `@dmeet/core/errors`). Absent from servers older than SDK 0.2.0. */
  errorId?: number;
  /** Server reference for support: the same string is in the server's log line. Absent on rate-limit refusals. */
  ref?: string;
  /** Values for the id's message placeholders. */
  params?: Record<string, string | number>;
}

// ------------------------------------------------------------------ telemetry (Meeting Insights)

/** One measurement window of one stream, from RTCPeerConnection.getStats(). */
export interface QualitySample {
  /** Start of the window, Unix ms (client clock). */
  at: number;
  windowSec: number;
  direction: 'send' | 'recv';
  media: 'audio' | 'video' | 'screen';
  /** For received streams: who sent it. */
  remoteParticipantId?: string | null;
  bitrateKbps?: number;
  packetLossPct?: number;
  jitterMs?: number;
  rttMs?: number;
  fps?: number;
  width?: number;
  height?: number;
  freezeCount?: number;
  freezeMs?: number;
  /** Audio: share of samples the receiver had to make up (lost or late). */
  concealmentPct?: number;
  qualityLimitation?: 'none' | 'cpu' | 'bandwidth' | 'other';
  availableOutKbps?: number;
}

export type ClientEventType = 'client.media_error' | 'client.ice_state' | 'client.connection_state' | 'client.ice_failed' | 'client.selected_path' | 'client.error';

export interface ClientTelemetryEvent {
  type: ClientEventType;
  /** Unix ms (client clock). */
  at: number;
  data?: Record<string, string | number | boolean | null>;
}

export interface ClientInfo {
  sdkVersion: string;
  /** web | react-native | electron */
  platform: string;
  userAgent?: string;
  /** wifi | ethernet | cellular | unknown (where the platform tells) */
  networkType?: string;
}

export interface TelemetryReport {
  /** When the app sent it (Unix ms, client clock): lets the server correct for clock differences. */
  sentAt?: number;
  /** Sent once per connection. */
  client?: ClientInfo;
  samples?: QualitySample[];
  events?: ClientTelemetryEvent[];
}

// ------------------------------------------------------------------ requests (client → server)

export interface Requests {
  /** Join a meeting. Resolves with 'waiting' when the waiting room is on; see the 'admitted' event. */
  join: {
    params: {
      meetingId: string;
      displayName: string;
      /** Our starting media state, shown to others right away. */
      micMuted: boolean;
      cameraOff: boolean;
      /** Join ticket from the DMeet API (POST /api/v1/meetings/by-code/:code/join-ticket). Required for company meetings that need sign-in or a passcode. */
      token?: string;
      /** From an earlier JoinedResult: rejoin as the same participant after a dropped connection. */
      resumeToken?: string;
      /** With resumeToken: the client still has its media connections and would like to keep them (see mediaKept). */
      keepMedia?: boolean;
    };
    result: JoinResult;
  };
  leave: { params: Record<string, never>; result: Record<string, never> };

  /** Send (or renegotiate) our media. `sdp` is an offer; the result holds the answer. */
  publish: {
    params: { sdp: string; streams: PublishedStream[] };
    result: { sdp: string };
  };
  /** Answer the server's 'subscriber-offer'. */
  'subscriber-answer': { params: { sdp: string }; result: Record<string, never> };
  /** ICE candidate for one of our two connections; null = gathering finished. */
  trickle: {
    params: { target: 'publisher' | 'subscriber'; candidate: IceCandidate | null };
    result: Record<string, never>;
  };
  /** Tell everyone our mic/camera/screen state changed. */
  'set-media-state': {
    params: { micMuted?: boolean; cameraOff?: boolean; screenSharing?: boolean };
    result: Record<string, never>;
  };

  'send-chat': { params: { text: string; toId?: string | null }; result: { message: ChatMessage } };
  'set-hand': { params: { raised: boolean }; result: Record<string, never> };
  'send-reaction': { params: { emoji: string }; result: Record<string, never> };
  /**
   * The network path of your receiving connection broke (for example Wi-Fi to mobile data): the server
   * answers, then sends a new subscriber-offer with fresh ICE credentials. To restart the sending side,
   * publish a new offer made with iceRestart.
   */
  'restart-ice': { params: Record<string, never>; result: Record<string, never> };
  /**
   * The camera quality you want to receive from one participant (their simulcast layer). The SDK sends
   * this itself, from the app's wish (setVideoQuality) and your network. Ignored for someone who sends
   * one size (their app didn't turn on simulcast). `participantId: '*'` sets the default for everyone you
   * haven't asked about by id, in one request (cameras you have no tile for, for example).
   */
  'set-video-quality': { params: { participantId: string; quality: VideoQuality }; result: Record<string, never> };

  /** Connection quality and client events for Meeting Insights. Sent by the SDK about every 30 seconds. */
  telemetry: { params: TelemetryReport; result: Record<string, never> };

  // Host and co-host only
  'mute-participant': { params: { participantId: string }; result: Record<string, never> };
  'mute-all': { params: Record<string, never>; result: Record<string, never> };
  'request-unmute': { params: { participantId: string }; result: Record<string, never> };
  'stop-video': { params: { participantId: string }; result: Record<string, never> };
  'lower-hand': { params: { participantId: string }; result: Record<string, never> };
  'remove-participant': { params: { participantId: string }; result: Record<string, never> };
  'set-locked': { params: { locked: boolean }; result: Record<string, never> };
  'set-waiting-room': { params: { enabled: boolean }; result: Record<string, never> };
  admit: { params: { participantId: string }; result: Record<string, never> };
  deny: { params: { participantId: string }; result: Record<string, never> };
  'admit-all': { params: Record<string, never>; result: Record<string, never> };
  /**
   * Spotlight someone for everyone (`on: true`), or remove their spotlight. Only people in the meeting.
   * When the list is full (1 today), the oldest entry makes way. Changes go out as 'meeting-updated'.
   */
  'set-spotlight': { params: { participantId: string; on: boolean }; result: Record<string, never> };
  /** Remove every spotlight. */
  'clear-spotlight': { params: Record<string, never>; result: Record<string, never> };

  // Host only
  'set-role': { params: { participantId: string; role: Role }; result: Record<string, never> };
  'end-meeting': { params: Record<string, never>; result: Record<string, never> };
}

export type Method = keyof Requests;
export type RequestParams<M extends Method> = Requests[M]['params'];
export type RequestResult<M extends Method> = Requests[M]['result'];

// ------------------------------------------------------------------ events (server → client)

export interface Events {
  'participant-joined': ParticipantInfo;
  'participant-updated': ParticipantInfo;
  'participant-left': { participantId: string; reason: 'left' | 'removed' | 'disconnected' };
  'meeting-updated': MeetingInfo;
  /** A new subscriber SDP offer: answer it with 'subscriber-answer'. */
  'subscriber-offer': { sdp: string; streams: SubscribedStream[] };
  chat: ChatMessage;
  reaction: { participantId: string; emoji: string };
  speaking: { participantId: string; speaking: boolean };

  /** Sent only to the participant concerned. */
  'muted-by-host': { byId: string };
  'video-stopped-by-host': { byId: string };
  'unmute-requested': { byId: string };
  removed: { byId: string };

  /** Sent only to hosts and co-hosts. */
  'waiting-room-updated': { waiting: WaitingParticipant[] };
  /** Sent to someone in the waiting room. */
  admitted: JoinedResult;
  denied: Record<string, never>;

  'meeting-ended': { byId: string | null };
}

export type EventName = keyof Events;

// ------------------------------------------------------------------ wire format

export interface RequestMessage<M extends Method = Method> {
  type: 'request';
  id: number;
  method: M;
  params: RequestParams<M>;
}

export type ResponseMessage<M extends Method = Method> =
  { type: 'response'; id: number; ok: true; result: RequestResult<M> } | { type: 'response'; id: number; ok: false; error: ProtocolError };

export interface EventMessage<E extends EventName = EventName> {
  type: 'event';
  event: E;
  data: Events[E];
}

export type ServerMessage = ResponseMessage | EventMessage;

/** Roles allowed to moderate (mute others, remove, admit…). */
export function canModerate(role: Role): boolean {
  return role === 'host' || role === 'cohost';
}
