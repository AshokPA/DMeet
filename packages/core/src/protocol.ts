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
  /**
   * While self-unmute is off: a host let this person speak ("Ask to unmute"). Cleared when a host mutes
   * them again, on "Mute all", or when self-unmute is turned back on. Absent from older servers: false.
   */
  unmuteAllowed?: boolean;
  /**
   * A host or co-host turned off chat for this person: they can still read, but not send (public or
   * private). Never set on hosts or co-hosts. Sent only when true; absent means false (and on older servers).
   */
  chatBlocked?: boolean;
}

export interface MeetingInfo {
  id: string;
  title: string;
  locked: boolean;
  waitingRoomEnabled: boolean;
  /** Unix time in milliseconds. */
  startedAt: number;
  /**
   * What participants may do. Starts from the meeting's options; hosts and co-hosts can change it during
   * the call ('set-features'), and every change goes out as 'meeting-updated'. Always present on servers
   * with in-call host controls (SDK 0.3.0); absent on older ones: treat everything as allowed.
   */
  features?: MeetingFeatures;
  /**
   * Participant ids a host or co-host spotlighted for everyone, oldest first (at most 1 today; more later).
   * Can name someone whose connection dropped: show them again when they're back. Absent from older
   * servers: treat as [] (and don't offer spotlight there).
   */
  spotlight?: string[];
}

export interface MeetingFeatures {
  /** False: participants can't send chat messages (everyone can still read). Hosts and co-hosts always can. */
  chat: boolean;
  /** False: participants can't send reactions. Hosts and co-hosts always can. */
  reactions: boolean;
  /** Who can share their screen. */
  screenShare: 'everyone' | 'hosts';
  /**
   * Participants may unmute themselves. False after "Mute all" with the switch off, or a host's choice.
   * Hosts and co-hosts always can. Absent from older servers: treat as true (and don't offer the switch).
   */
  selfUnmute?: boolean;
}

/**
 * Host actions a server understands beyond the base protocol (see JoinedResult.capabilities). Clients
 * ignore names they don't know.
 */
export type ServerCapability = 'request-video' | 'chat-block';

/** Someone a host removed and blocked from rejoining this session. Sent only to hosts and co-hosts. */
export interface BlockedParticipant {
  /** Their participant id at removal (a signed-in user keeps it for the whole session). */
  id: string;
  displayName: string;
  /** Unix time in milliseconds. */
  blockedAt: number;
  /** Who removed them. */
  byId: string;
}

/** Why a host stopped your screen share: one host action, or sharing became hosts-only. */
export type ScreenShareStopReason = 'host' | 'hosts-only';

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
  /** Hosts and co-hosts only: people blocked from rejoining. Absent for others and on older servers. */
  blocked?: BlockedParticipant[];
  /** Host actions this server understands. Absent on older servers: none. */
  capabilities?: ServerCapability[];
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
  /**
   * Mute everyone except you. `selfUnmute: false` also stops participants unmuting themselves (hard mute),
   * set before anyone is muted; `true` lets them again; absent leaves it as it is.
   */
  'mute-all': { params: { selfUnmute?: boolean }; result: Record<string, never> };
  /** Ask someone to unmute. While self-unmute is off, this also lets that one person unmute (unmuteAllowed). */
  'request-unmute': { params: { participantId: string }; result: Record<string, never> };
  /** Turn off someone's camera. A co-host can't turn off the host's. The person can turn it back on. */
  'stop-video': { params: { participantId: string }; result: Record<string, never> };
  /**
   * Ask someone to turn their camera on ('video-requested' to them only); they choose. The server never
   * turns a camera on. Nothing happens when their camera is already on, they are reconnecting, or anyone
   * asked them within the last 10 seconds.
   */
  'request-video': { params: { participantId: string }; result: Record<string, never> };
  /**
   * Turn chat off (`blocked: true`) or back on for one participant. They can still read. Not for hosts and
   * co-hosts. A signed-in user stays blocked if they leave and rejoin this session.
   */
  'set-chat-blocked': { params: { participantId: string; blocked: boolean }; result: Record<string, never> };
  'lower-hand': { params: { participantId: string }; result: Record<string, never> };
  /** Lower every raised hand at once. Goes out as one 'participants-changed'. */
  'lower-all-hands': { params: Record<string, never>; result: Record<string, never> };
  /** Stop one person's screen share. Nothing happens if they aren't sharing. They can share again unless sharing is hosts-only. */
  'stop-screen-share': { params: { participantId: string }; result: Record<string, never> };
  /**
   * Remove someone. `block` (default true) keeps a signed-in user out of this live session; `blocked` in the
   * result says whether that happened (never for guests, who have no account, or the meeting's organizer).
   */
  'remove-participant': { params: { participantId: string; block?: boolean }; result: { blocked: boolean } };
  /** Let a blocked person join again. `participantId` is a BlockedParticipant id. Nothing happens if they aren't blocked. */
  'unblock-participant': { params: { participantId: string }; result: Record<string, never> };
  /** Change what participants may do, during the call. Fields left out keep their values. Session only. */
  'set-features': { params: Partial<MeetingFeatures>; result: Record<string, never> };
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
  /** One change applied to several people at once ("Mute all", "Lower all hands"). byId: the host who did it. */
  'participants-changed': {
    participantIds: string[];
    changes: Partial<Pick<ParticipantInfo, 'micMuted' | 'handRaised' | 'unmuteAllowed'>>;
    byId: string | null;
  };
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
  /** A host or co-host asks you to turn your camera on. Never turn it on without the person choosing to. */
  'video-requested': { byId: string };
  /** A host or co-host turned your chat off or back on (sent to each of your devices in the meeting). */
  'chat-block-changed': { byId: string; blocked: boolean };
  'screen-share-stopped-by-host': { byId: string; reason: ScreenShareStopReason };
  /** blocked: you can't rejoin this session. Absent from older servers. */
  removed: { byId: string; blocked?: boolean };

  /** Sent only to hosts and co-hosts. */
  'waiting-room-updated': { waiting: WaitingParticipant[] };
  'blocked-updated': { blocked: BlockedParticipant[] };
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

/** What an older server (no features) or a missing field means: everything allowed. */
export const DEFAULT_FEATURES: Readonly<Required<MeetingFeatures>> = { chat: true, reactions: true, screenShare: 'everyone', selfUnmute: true };

/** The meeting's features with defaults filled in for older servers. */
export function resolveFeatures(features: MeetingFeatures | null | undefined): Required<MeetingFeatures> {
  return { ...DEFAULT_FEATURES, ...features, selfUnmute: features?.selfUnmute ?? true };
}

/**
 * The one rule for what someone may do, shared by the DMeet server, the SDK and the apps. Hosts and
 * co-hosts may always; participants as the features allow (unmute also when a host asked them to).
 */
export function mayUnmute(role: Role, features: MeetingFeatures | null | undefined, unmuteAllowed = false): boolean {
  return canModerate(role) || features?.selfUnmute !== false || unmuteAllowed;
}

/** See {@link mayUnmute}. Participants also not while a host turned off their chat (`chatBlocked`). */
export function mayChat(role: Role, features: MeetingFeatures | null | undefined, chatBlocked = false): boolean {
  return canModerate(role) || (!chatBlocked && features?.chat !== false);
}

/** See {@link mayUnmute}. */
export function mayReact(role: Role, features: MeetingFeatures | null | undefined): boolean {
  return canModerate(role) || features?.reactions !== false;
}

/** See {@link mayUnmute}. */
export function mayShareScreen(role: Role, features: MeetingFeatures | null | undefined): boolean {
  return canModerate(role) || features?.screenShare !== 'hosts';
}
