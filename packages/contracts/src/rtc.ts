import type { MeetingSettings } from './settings.js';

/**
 * Live-session records (docs/backend/plan.md §8.3, §10). The DMeet server writes them to the
 * Valkey list {@link RTC_EVENTS_QUEUE}; the worker stores them and runs the incident detector.
 */

export const RTC_EVENTS_QUEUE = 'dmeet:rtc-events';
/** Valkey key of a company meeting's policy, for joins without a ticket. */
export const meetingPolicyKey = (code: string) => `dmeet:meeting:${code}`;

export type RtcRole = 'host' | 'cohost' | 'participant';
export type ParticipantKind = 'member' | 'guest' | 'anonymous';

/** Signed by the API (HS256, JOIN_TICKET_SECRET), checked by the DMeet server in `join.token`. */
export interface JoinTicketClaims {
  v: 1;
  code: string;
  meetingId: string;
  orgId: string;
  title: string;
  kind: 'member' | 'guest';
  userId: string | null;
  name: string;
  role: RtcRole;
  /** Skips the waiting room. */
  bypassLobby: boolean;
  settings: MeetingSettings;
}

export const RTC_EVENT_TYPES = [
  // session
  'session.started', // data: { code, meetingId?, orgId?, title, mediaRoom, settings? }
  'session.ended', // data: { reason: SessionEndReason }
  'meeting.locked',
  'meeting.unlocked',
  'meeting.spotlight_changed', // data: { participantIds, action: 'on' | 'off' | 'clear' }; participantId = by, targetParticipantId = about (on/off)
  'waiting_room.toggled', // data: { enabled }
  'meeting.features_changed', // data: { changes } (the MeetingFeatures fields that changed); participantId = by
  'meeting.hands_lowered', // data: { count }; participantId = by
  // participant
  'participant.join_failed', // data: { code, message, name }
  'participant.waiting',
  'participant.admitted', // targetParticipantId = admitted, participantId = by
  'participant.denied',
  'participant.joined', // data: ParticipantJoinedData
  'participant.resumed',
  'participant.left', // data: { reason: 'left' | 'removed' | 'disconnected', closeCode? }
  'participant.seat_released', // resume window expired after a drop
  'participant.removed', // participantId = by, targetParticipantId = removed; data: { blocked } (kept out of this session)
  'participant.unblocked', // participantId = by, targetParticipantId = let back in
  'participant.role_changed', // data: { role }
  'participant.chat_blocked', // data: { blocked }; participantId = by, targetParticipantId = whose chat
  // connection
  'connection.opened', // data: { userAgent?, ipHash?, geoCountry? }
  'connection.closed', // data: { code, reason }
  'connection.client_info', // data: ClientInfo
  // media
  'media.webrtc_up',
  'media.hangup', // data: { reason }
  'media.session_lost',
  'media.subscribe_failed', // data: { message }
  'media.publish_failed', // data: { message }
  'media.mic_muted',
  'media.mic_unmuted',
  'media.camera_off',
  'media.camera_on',
  'media.screen_share_started',
  'media.screen_share_stopped',
  'media.muted_by_host', // targetParticipantId = muted
  'media.screen_share_stopped_by_host', // data: { reason: 'host' | 'hosts-only' }; participantId = by, targetParticipantId = whose share
  'media.video_stopped_by_host', // participantId = by, targetParticipantId = whose camera
  'media.video_requested', // "Ask to turn on camera"; participantId = by, targetParticipantId = asked
  'media.slow_link', // data: { uplink, lost } (the media server saw many lost packets)
  // from the app (SDK telemetry)
  'client.media_error', // data: { code, name?, message }
  'client.ice_state', // data: { target, state }
  'client.connection_state', // data: { target, state }
  'client.ice_failed', // data: { target, localCandidateType? }
  'client.selected_path', // data: { target, localType, remoteType, protocol, relayProtocol? }
  'client.error', // data: { message }
  'quality.sample', // data: QualitySample (stored in quality_samples, not rtc_events)
  // server and infrastructure
  'media_server.disconnected',
  'realtime.node_started',
  'realtime.node_stopping',
] as const;
export type RtcEventType = (typeof RTC_EVENT_TYPES)[number];

export type RtcEventSource = 'server' | 'client' | 'media' | 'infra';
export type RtcSeverity = 'info' | 'warning' | 'error';

export interface RtcEventRecord {
  /** UUIDv7. */
  id: string;
  type: RtcEventType;
  /** Server time, Unix ms. */
  at: number;
  /** App time for client events, Unix ms. */
  clientAt?: number;
  source: RtcEventSource;
  severity: RtcSeverity;
  /** Live session (rtc_sessions.id); null for node-level events. */
  sessionId: string | null;
  /** Meeting code of the session. */
  code?: string;
  /** Realtime node that wrote it. */
  node: string;
  participantId?: string;
  connectionId?: string;
  targetParticipantId?: string;
  data?: Record<string, unknown>;
}

export interface ParticipantJoinedData {
  name: string;
  kind: ParticipantKind;
  userId: string | null;
  orgId: string | null;
  role: RtcRole;
  micMuted: boolean;
  cameraOff: boolean;
  joinMethod: 'ticket' | 'link';
}

export type SessionEndReason = 'host_ended' | 'all_left' | 'media_server_lost' | 'server_restart' | 'error';

/**
 * Leave reasons (plan §10.5), computed by the worker from the events.
 * Kept by choice: left. Host or policy: removed_by_host, denied_entry, meeting_locked, host_ended.
 */
export type LeaveReason =
  'left' | 'host_ended' | 'removed_by_host' | 'denied_entry' | 'network_lost' | 'media_server_failure' | 'server_restart' | 'app_closed' | 'still_in_meeting' | 'unknown';

/** One measurement window of one stream. Keep in step with `QualitySample` in packages/core/src/protocol.ts. */
export interface QualitySample {
  at: number;
  windowSec: number;
  direction: 'send' | 'recv';
  media: 'audio' | 'video' | 'screen';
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
  concealmentPct?: number;
  qualityLimitation?: 'none' | 'cpu' | 'bandwidth' | 'other';
  availableOutKbps?: number;
}

/** Incident taxonomy (plan §10.6). */
export const INCIDENT_CAUSES = [
  'server_restart',
  'media_server',
  'signaling_server',
  'client_network',
  'firewall_needs_turn',
  'turn_server',
  'load_after_join',
  'client_cpu',
  'permission_denied',
  'device_in_use',
  'device_missing',
  'app_closed',
  'host_action',
  'unknown',
] as const;
export type IncidentCause = (typeof INCIDENT_CAUSES)[number];

export const INCIDENT_TYPES = ['participant_drop', 'join_failure', 'media_failure', 'poor_quality', 'mass_disconnect', 'device_error', 'host_action'] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];

export type Confidence = 'high' | 'medium' | 'low';

export const DETECTOR_VERSION = 1;
