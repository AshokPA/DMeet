import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { meetingPolicyKey, type MeetingPolicy } from '@dmeet/contracts';
import { config } from '../config.js';

export interface EmailJob {
  to: string;
  template: 'invitation' | 'meeting-invite';
  params: Record<string, string>;
}

export interface Valkey {
  redis: Redis;
  emailQueue: Queue<EmailJob>;
  publishPolicy: (code: string, policy: (MeetingPolicy & { cancelled?: boolean }) | null) => Promise<void>;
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
  return {
    redis,
    emailQueue,
    async publishPolicy(code, policy) {
      try {
        if (policy) await redis.set(meetingPolicyKey(code), JSON.stringify(policy));
        else await redis.del(meetingPolicyKey(code));
      } catch (err) {
        // The ticket still carries the policy; joins without a ticket fall back to the in-memory copy.
        log.error({ err: (err as Error).message, code }, 'could not publish the meeting policy');
      }
    },
    async close() {
      await emailQueue.close();
      redis.disconnect();
    },
  };
}
