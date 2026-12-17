import type { FastifyBaseLogger } from 'fastify';
import { MAIL_STATUS_KEY, type MailStatus } from '@dmeet/contracts';
import type { Valkey } from './valkey.js';

/** What the worker last said about the mailbox. Null when it stopped saying anything (3 minutes), or Valkey is down. */
export async function readMailStatus(valkey: Pick<Valkey, 'redis'>, log: FastifyBaseLogger): Promise<MailStatus | null> {
  try {
    const raw = await valkey.redis.get(MAIL_STATUS_KEY);
    return raw ? (JSON.parse(raw) as MailStatus) : null;
  } catch (err) {
    log.warn({ err: (err as Error).message }, 'could not read the mail status');
    return null;
  }
}
