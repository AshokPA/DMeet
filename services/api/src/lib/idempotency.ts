import type { FastifyRequest } from 'fastify';
import { IDEMPOTENCY_HEADER } from '@dmeet/contracts';
import { CREATE_STILL_RUNNING } from '@dmeet/core/errors';
import { ApiError } from './errors.js';
import type { Valkey } from './valkey.js';

const IDEMPOTENCY_TTL_SEC = 24 * 60 * 60;

/** The Valkey key for this request's `Idempotency-Key` header, or null when it has none (or a malformed one). */
export function idempotencyKey(req: FastifyRequest, scope: string, userId: string): string | null {
  const raw = req.headers[IDEMPOTENCY_HEADER];
  return typeof raw === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(raw) ? `dmeet:idem:${scope}:${userId}:${raw}` : null;
}

/**
 * Retry-safe create: the first request with a key runs `create` and stores the new id for 24 hours;
 * a repeat gets `replay(id)` instead of a second item. A repeat while the first is still running is a
 * `conflict`. Without a key it just creates.
 */
export async function idempotent<T>(valkey: Valkey, key: string | null, create: () => Promise<{ id: string; value: T }>, replay: (id: string) => Promise<T>): Promise<T> {
  if (key) {
    const first = await valkey.redis.set(key, 'pending', 'EX', IDEMPOTENCY_TTL_SEC, 'NX');
    if (first !== 'OK') {
      const earlier = await valkey.redis.get(key);
      if (!earlier || earlier === 'pending') throw new ApiError(CREATE_STILL_RUNNING);
      return replay(earlier);
    }
  }
  try {
    const { id, value } = await create();
    if (key) await valkey.redis.set(key, id, 'EX', IDEMPOTENCY_TTL_SEC);
    return value;
  } catch (err) {
    if (key) await valkey.redis.del(key).catch(() => undefined);
    throw err;
  }
}
