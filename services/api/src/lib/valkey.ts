import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import {
  EMAIL_ATTEMPTS,
  EMAIL_PRIORITY,
  EMAIL_QUEUE,
  EMAIL_RETRY_MS,
  meetingPolicyKey,
  POLICY_TOMBSTONE_TTL_SEC,
  type EmailJob,
  type MeetingPolicy,
  type MeetingTombstone,
} from '@dmeet/contracts';
import { config } from '../config.js';
import { metrics } from './metrics.js';

export interface Valkey {
  redis: Redis;
  /** Hands an email to the worker. False (logged) when Valkey didn't take it in time: the request goes on without it. */
  queueEmail: (job: EmailJob) => Promise<boolean>;
  /** The rules of a joinable meeting (no expiry). */
  publishPolicy: (code: string, policy: MeetingPolicy) => Promise<void>;
  /** A closed code, refused for `POLICY_TOMBSTONE_TTL_SEC`. */
  publishTombstone: (code: string, tombstone: MeetingTombstone) => Promise<void>;
  close: () => Promise<void>;
}

/** A request never waits longer than this for the email queue. */
const QUEUE_TIMEOUT_MS = 2000;

/** Valkey: meeting policies for the DMeet server, and job queues for the worker. */
export function createValkey(log: Logger): Valkey {
  const redis = new Redis(config.valkeyUrl, { maxRetriesPerRequest: 2, commandTimeout: 2000, lazyConnect: false });
  redis.on('error', (err) => log.warn({ err: err.message }, 'valkey error'));
  const emailQueue = new Queue<EmailJob>(EMAIL_QUEUE, {
    connection: { url: config.valkeyUrl },
    // Finished and failed jobs go at once: their data holds invitation links and addresses.
    defaultJobOptions: { attempts: EMAIL_ATTEMPTS, backoff: { type: 'exponential', delay: EMAIL_RETRY_MS }, removeOnComplete: true, removeOnFail: true },
  });
  emailQueue.on('error', (err) => log.warn({ err: err.message }, 'email queue error'));
  const queueEmail = async (job: EmailJob) => {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        emailQueue.add(job.template, job, { priority: EMAIL_PRIORITY[job.template] }),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('no answer in time')), QUEUE_TIMEOUT_MS);
        }),
      ]);
      return true;
    } catch (err) {
      log.warn({ err: (err as Error).message, template: job.template }, 'could not queue an email');
      return false;
    } finally {
      clearTimeout(timer);
    }
  };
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
    queueEmail,
    publishPolicy: (code, policy) => write(code, JSON.stringify(policy)),
    publishTombstone: (code, tombstone) => write(code, JSON.stringify(tombstone), POLICY_TOMBSTONE_TTL_SEC),
    async close() {
      await emailQueue.close();
      redis.disconnect();
    },
  };
}
