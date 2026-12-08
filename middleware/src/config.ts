import { hostname } from 'node:os';
import type { IceServer } from '@dmeet/core/protocol';

const production = process.env.NODE_ENV === 'production';

function parseIceServers(value: string | undefined): IceServer[] {
  if (!value) return [{ urls: 'stun:stun.l.google.com:19302' }];
  try {
    return JSON.parse(value) as IceServer[];
  } catch {
    throw new Error('ICE_SERVERS must be JSON, e.g. [{"urls":"turn:turn.example.com:3478","username":"u","credential":"p"}]');
  }
}

export const config = {
  /** Port the DMeet server listens on. Clients connect to ws://<host>:<port>. */
  port: Number(process.env.PORT ?? 4000),
  /** Media server WebSocket address. Only this server talks to it. */
  mediaServerUrl: process.env.MEDIA_SERVER_URL ?? 'ws://localhost:8188',
  /** Media server room admin key, if one is set in its room plugin config. */
  mediaAdminKey: process.env.MEDIA_ADMIN_KEY || undefined,
  /** STUN/TURN servers handed to clients (JSON array). */
  iceServers: parseIceServers(process.env.ICE_SERVERS),
  /** How long a dropped participant can rejoin as the same person (same id and role). */
  resumeGraceMs: Number(process.env.RESUME_GRACE_MS ?? 30_000),
  /** How long an empty meeting is kept before its media room is destroyed. */
  emptyMeetingTtlMs: Number(process.env.EMPTY_MEETING_TTL_MS ?? 60_000),
  /** Max bitrate per publisher, bits per second. */
  publisherBitrate: Number(process.env.PUBLISHER_BITRATE ?? 1_024_000),
  /** trace | debug | info | warn | error */
  logLevel: process.env.LOG_LEVEL ?? 'info',
  prettyLogs: !production,
  /** Checks join tickets from the DMeet API (same secret as the API). */
  joinTicketSecret: process.env.JOIN_TICKET_SECRET || (production ? '' : 'dev-only-join-ticket-secret-0123456789'),
  /** Valkey: company meeting policies, and the event list the worker reads for Meeting Insights. */
  valkeyUrl: process.env.VALKEY_URL || 'redis://localhost:6379',
  /** Record live-session events for Meeting Insights. */
  recordEvents: process.env.RECORD_EVENTS !== 'false',
  /** Name of this realtime node in Insights. */
  nodeName: process.env.REALTIME_NODE || hostname(),
};
