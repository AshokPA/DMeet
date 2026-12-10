import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { meetingPolicyKey, POLICY_TOMBSTONE_TTL_SEC, type MeetingPolicy, type MeetingTombstone } from '@dmeet/contracts';
import { config } from '../config.js';
import { metrics } from './metrics.js';

export interface EmailJob {
  to: string;
  template: 'invitation' | 'owner-invitation' | 'meeting-invite';
  params: Record<string, string>;
}

export interface Valkey {
  redis: Redis;
  emailQueue: Queue<EmailJob>;
  /** The rules of a joinable meeting (no expiry). */
  publishPolicy: (code: string, policy: MeetingPolicy) => Promise<void>;
  /** A closed code, refused for `POLICY_TOMBSTONE_TTL_SEC`. */
  publishTombstone: (code: string, tombstone: MeetingTombstone) => Promise<void>;
  close: () => Promise<void>;
}

/** Valkey: meeting policies for the DMeet server, and job queues for the worker. */
export function createValkey(log: Logger): Valkey {
  const redis = new Redis(config.valkeyUrl, { maxRetriesPerRequest: 2, commandTimeout: 2000, lazyConnect: false });
  redis.on('error', (err) => log.warn({ err: err.message }, 'valkey error'));
  const emailQueue = new Queue<EmailJob>('email', {
    connection: { url: config.valkeyUrl },
    defaultJobOptions: { attempts: 5, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 1000, removeOnFail: 1000 },
  });
  /** The database is the source of truth: a failed write is counted, logged and repaired by the worker's resync. */
  const write = async (code: string, value: string, ttlSec?: number) => {
    try {
      if (ttlSec) await redis.set(meetingPolicyKey(code), value, 'EX', ttlSec);
      else await redis.set(meetingPolicyKey(code), value);
    } catch (err) {
      metrics.policyPublishFailures.inc();
      log.error({ err: (err as Error).message, code }, 'could not publish the meeting policy; the worker resync repairs it');
    }
  };
  return {
    redis,
    emailQueue,
    publishPolicy: (code, policy) => write(code, JSON.stringify(policy)),
    publishTombstone: (code, tombstone) => write(code, JSON.stringify(tombstone), POLICY_TOMBSTONE_TTL_SEC),
    async close() {
      await emailQueue.close();
      redis.disconnect();
    },
  };
}
