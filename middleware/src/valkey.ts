import { Redis } from 'ioredis';
import { meetingPolicyKey, RTC_EVENTS_QUEUE, uuidv7, type MeetingPolicy, type RtcEventRecord, type RtcEventSource, type RtcEventType, type RtcSeverity } from '@dmeet/contracts';
import { config } from './config.js';
import { logger } from './logger.js';

/**
 * Valkey, used for two things. Neither ever blocks a meeting: when Valkey is down, events are
 * dropped (bounded buffer) and policy lookups answer "unknown".
 */
const redis = new Redis(config.valkeyUrl, { maxRetriesPerRequest: 1, commandTimeout: 1000, enableOfflineQueue: false, lazyConnect: true });
let warned = false;
redis.on('error', (err) => {
  if (!warned) logger.warn({ err: err.message }, 'valkey unavailable: Meeting Insights events are not recorded until it is back');
  warned = true;
});
redis.on('ready', () => {
  if (warned) logger.info('valkey connected');
  warned = false;
});
void redis.connect().catch(() => undefined);

// ---------------------------------------------------------------- company meeting policies

/** The policy the API published for a meeting code; null = not a company meeting; undefined = couldn't ask. */
export async function lookupPolicy(code: string): Promise<(MeetingPolicy & { cancelled?: boolean }) | null | undefined> {
  if (redis.status !== 'ready') return undefined;
  try {
    const raw = await redis.get(meetingPolicyKey(code));
    return raw ? (JSON.parse(raw) as MeetingPolicy) : null;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------- Meeting Insights events

const MAX_BUFFER = 20_000;
const FLUSH_MS = 1000;
let buffer: RtcEventRecord[] = [];
let dropped = 0;

export interface EventInput {
  type: RtcEventType;
  sessionId: string | null;
  code?: string;
  participantId?: string;
  connectionId?: string;
  targetParticipantId?: string;
  data?: Record<string, unknown>;
  severity?: RtcSeverity;
  source?: RtcEventSource;
  clientAt?: number;
  at?: number;
}

/** Queue an event for the worker. Sent in batches every second. */
export function record(e: EventInput): void {
  if (!config.recordEvents) return;
  if (buffer.length >= MAX_BUFFER) {
    dropped++;
    return;
  }
  const at = e.at ?? Date.now();
  buffer.push({
    id: uuidv7(at),
    type: e.type,
    at,
    clientAt: e.clientAt,
    source: e.source ?? (e.type.startsWith('client.') || e.type === 'quality.sample' ? 'client' : e.type.startsWith('media') ? 'media' : 'server'),
    severity: e.severity ?? 'info',
    sessionId: e.sessionId,
    code: e.code,
    node: config.nodeName,
    participantId: e.participantId,
    connectionId: e.connectionId,
    targetParticipantId: e.targetParticipantId,
    data: e.data,
  });
}

export async function flushEvents(): Promise<void> {
  if (!buffer.length || redis.status !== 'ready') return;
  const batch = buffer;
  buffer = [];
  try {
    // Chunks keep each list item small.
    for (let i = 0; i < batch.length; i += 200) await redis.rpush(RTC_EVENTS_QUEUE, JSON.stringify(batch.slice(i, i + 200)));
    if (dropped) logger.warn({ dropped }, 'Meeting Insights events were dropped while Valkey was unavailable');
    dropped = 0;
  } catch (err) {
    buffer = batch.concat(buffer).slice(-MAX_BUFFER);
    logger.debug({ err: (err as Error).message }, 'event flush failed; will retry');
  }
}

const timer = setInterval(() => void flushEvents(), FLUSH_MS);
timer.unref();

export async function closeValkey(): Promise<void> {
  clearInterval(timer);
  await flushEvents();
  redis.disconnect();
}
