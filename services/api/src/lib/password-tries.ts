import { createHmac } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { TOO_MANY_PASSWORD_TRIES } from '@dmeet/core/errors';
import { config } from '../config.js';
import { ApiError } from './errors.js';
import { metrics } from './metrics.js';
import type { Valkey } from './valkey.js';

/** Wrong passwords for one email: from one address, and from anywhere. */
const FROM_ONE_ADDRESS = { max: 10, windowSec: 15 * 60 };
const FROM_ANYWHERE = { max: 100, windowSec: 24 * 60 * 60 };
/** Reset emails for one email, from anywhere: enough for a lost one, too few to flood an inbox. */
const RESETS = [
  { name: 'hour', max: 3, windowSec: 60 * 60 },
  { name: 'day', max: 6, windowSec: 24 * 60 * 60 },
];

/** Keys hold a keyed hash, so nobody reading Valkey learns which emails or addresses were tried. */
const hidden = (value: string) => createHmac('sha256', config.jwtSecret).update(`password-tries:${value}`).digest('base64url').slice(0, 32);
const keys = (email: string, ip: string) => {
  const e = hidden(email.toLowerCase());
  return { address: `dmeet:password-tries:${e}:${hidden(ip)}`, anywhere: `dmeet:password-tries:${e}` };
};

type Redis = Pick<Valkey['redis'], 'multi' | 'del'>;
type Tries = { valkey: { redis: Redis }; req: Pick<FastifyRequest, 'ip' | 'log'>; email: string };

/** Adds one and answers the count and the seconds until it starts again. The window starts at the first try. */
async function count(redis: Redis, key: string, windowSec: number): Promise<{ tries: number; ttl: number }> {
  const results = await redis.multi().incr(key).expire(key, windowSec, 'NX').ttl(key).exec();
  const failed = results?.find(([err]) => err);
  if (!results || failed) throw failed?.[0] ?? new Error('no answer from Valkey');
  return { tries: Number(results[0]?.[1]), ttl: Number(results[2]?.[1]) };
}

/**
 * Counts a password try for an email before the password is checked, so guesses sent at the same time
 * can't slip past, and refuses (41003) past the limits. An email with no account is counted the same.
 * With Valkey down, people are let in, like the API's other limits.
 */
export async function countPasswordTry({ valkey, req, email }: Tries): Promise<void> {
  const k = keys(email, req.ip);
  for (const [key, limit] of [
    // This order: an address that is already refused doesn't use up the email's daily tries.
    [k.address, FROM_ONE_ADDRESS],
    [k.anywhere, FROM_ANYWHERE],
  ] as const) {
    let result: { tries: number; ttl: number };
    try {
      result = await count(valkey.redis, key, limit.windowSec);
    } catch (err) {
      req.log.warn({ err: (err as Error).message }, 'password tries could not be counted');
      return;
    }
    if (result.tries > limit.max) {
      metrics.passwordTriesLimited.inc();
      throw new ApiError(TOO_MANY_PASSWORD_TRIES, { params: { minutes: Math.max(1, Math.ceil(result.ttl / 60)) } });
    }
  }
}

/**
 * Whether another reset email may go to this email. The person asking isn't told (the page would say
 * which emails get email); the link they already have still works.
 */
export async function mayAskForReset({ valkey, req, email }: Tries): Promise<boolean> {
  try {
    for (const { name, max, windowSec } of RESETS) {
      const { tries } = await count(valkey.redis, `dmeet:password-resets:${name}:${hidden(email.toLowerCase())}`, windowSec);
      if (tries > max) {
        req.log.info({ limit: `${max} per ${name}` }, 'no reset email: too many for this email');
        return false;
      }
    }
  } catch (err) {
    req.log.warn({ err: (err as Error).message }, 'reset requests could not be counted');
  }
  return true;
}

/** After the right password (or a reset): the email's tries start again at zero. */
export async function clearPasswordTries({ valkey, req, email }: Tries): Promise<void> {
  const k = keys(email, req.ip);
  await valkey.redis.del(k.address, k.anywhere).catch((err: Error) => req.log.warn({ err: err.message }, 'password tries could not be cleared'));
}
