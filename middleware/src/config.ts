import { hostname } from 'node:os';
import { z } from 'zod';
import type { IceServer } from '@dmeet/core/protocol';

/**
 * The DMeet server's settings, read once from the environment and checked at startup: a missing or bad
 * value stops the server with a message naming the variable (deploy/install.sh writes /etc/dmeet/dmeet.env).
 */
const production = process.env.NODE_ENV === 'production';

const iceServerSchema = z.object({
  urls: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  username: z.string().optional(),
  credential: z.string().optional(),
});

/** A JSON value in an environment variable. */
const json = <T extends z.ZodType>(inner: T, example: string) =>
  z
    .string()
    .transform((v, ctx) => {
      try {
        return JSON.parse(v) as unknown;
      } catch {
        ctx.addIssue({ code: 'custom', message: `must be JSON, e.g. ${example}` });
        return z.NEVER;
      }
    })
    .pipe(inner);

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MEDIA_SERVER_URL: z.string().url().default('ws://localhost:8188'),
  MEDIA_ADMIN_KEY: z.string().min(1).optional(),
  /** STUN servers (and, in development, static TURN servers) handed to clients. */
  ICE_SERVERS: json(z.array(iceServerSchema), '[{"urls":"stun:stun.example.com:3478"}]').optional(),
  /** TURN with time-limited credentials (coturn use-auth-secret): the shared secret, and the TURN urls. */
  TURN_SECRET: z.string().min(16).optional(),
  TURN_URLS: json(z.array(z.string().regex(/^turns?:/, 'TURN urls start with turn: or turns:')).min(1), '["turn:turn.example.com:3478?transport=udp"]').optional(),
  /** How long a TURN credential works, seconds. */
  TURN_TTL_SEC: z.coerce
    .number()
    .int()
    .min(300)
    .max(7 * 86_400)
    .default(12 * 3600),
  RESUME_GRACE_MS: z.coerce.number().int().min(0).max(600_000).default(30_000),
  EMPTY_MEETING_TTL_MS: z.coerce.number().int().min(0).max(3_600_000).default(60_000),
  PUBLISHER_BITRATE: z.coerce.number().int().min(64_000).max(20_000_000).default(1_024_000),
  /** Requests one connection may send per second (sustained) and in a burst. trickle is not counted. */
  RATE_LIMIT_PER_SEC: z.coerce.number().min(1).max(1000).default(20),
  RATE_LIMIT_BURST: z.coerce.number().int().min(1).max(5000).default(60),
  /** Port for /metrics, served on 127.0.0.1 only. 0 turns metrics off. */
  METRICS_PORT: z.coerce.number().int().min(0).max(65535).default(9400),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent']).default('info'),
  JOIN_TICKET_SECRET: z.string().min(16).optional(),
  VALKEY_URL: z.string().url().default('redis://localhost:6379'),
  RECORD_EVENTS: z.enum(['true', 'false']).default('true'),
  REALTIME_NODE: z.string().min(1).max(64).optional(),
});

function load() {
  // An empty variable means "not set".
  const parsed = schema.safeParse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== '')));
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`The DMeet server's settings are not valid:\n${lines}`);
  }
  const env = parsed.data;
  if (!!env.TURN_SECRET !== !!env.TURN_URLS) throw new Error("The DMeet server's settings are not valid:\n  TURN_SECRET and TURN_URLS: set both, or neither");
  return env;
}

const env = load();

export const config = {
  /** Port the DMeet server listens on. Clients connect to ws://<host>:<port>. */
  port: env.PORT,
  /** Media server WebSocket address. Only this server talks to it. */
  mediaServerUrl: env.MEDIA_SERVER_URL,
  /** Media server room admin key, if one is set in its room plugin config. */
  mediaAdminKey: env.MEDIA_ADMIN_KEY,
  /** STUN (and static TURN) servers handed to clients. */
  iceServers: (env.ICE_SERVERS ?? [{ urls: 'stun:stun.l.google.com:19302' }]) as IceServer[],
  /** Time-limited TURN credentials per participant (see signaling/turn.ts); null = none. */
  turn: env.TURN_SECRET && env.TURN_URLS ? { secret: env.TURN_SECRET, urls: env.TURN_URLS, ttlSec: env.TURN_TTL_SEC } : null,
  /** How long a dropped participant can rejoin as the same person (same id and role). */
  resumeGraceMs: env.RESUME_GRACE_MS,
  /** How long an empty meeting is kept before its media room is destroyed. */
  emptyMeetingTtlMs: env.EMPTY_MEETING_TTL_MS,
  /** Max bitrate per publisher, bits per second. */
  publisherBitrate: env.PUBLISHER_BITRATE,
  /** Per-connection request limit (token bucket). */
  rateLimit: { perSec: env.RATE_LIMIT_PER_SEC, burst: env.RATE_LIMIT_BURST },
  metricsPort: env.METRICS_PORT,
  /** trace | debug | info | warn | error */
  logLevel: env.LOG_LEVEL,
  prettyLogs: !production,
  /** Checks join tickets from the DMeet API (same secret as the API). */
  joinTicketSecret: env.JOIN_TICKET_SECRET || (production ? '' : 'dev-only-join-ticket-secret-0123456789'),
  /** Valkey: company meeting policies, and the event list the worker reads for Meeting Insights. */
  valkeyUrl: env.VALKEY_URL,
  /** Record live-session events for Meeting Insights. */
  recordEvents: env.RECORD_EVENTS !== 'false',
  /** Name of this realtime node in Insights. */
  nodeName: env.REALTIME_NODE || hostname(),
};
