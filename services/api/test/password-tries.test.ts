import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import pino from 'pino';
import type { FastifyInstance } from 'fastify';
import { TOO_MANY_PASSWORD_TRIES } from '@dmeet/core/errors';
import type { ApiErrorBody } from '@dmeet/contracts';
import { buildApp, type Deps } from '../src/app.js';
import { hashPassword } from '../src/lib/crypto.js';
import { ApiError } from '../src/lib/errors.js';
import { clearPasswordTries, countPasswordTry } from '../src/lib/password-tries.js';

/** The counters, in memory. `down` fails every command, like an unreachable Valkey. */
const store = new Map<string, number>();
let down = false;
const redis = {
  multi() {
    let n = 0;
    const chain = {
      incr(key: string) {
        n = (store.get(key) ?? 0) + 1;
        if (!down) store.set(key, n);
        return chain;
      },
      expire: () => chain,
      ttl: () => chain,
      exec: async () => {
        if (down) throw new Error('connection refused');
        return [
          [null, n],
          [null, 1],
          [null, 600],
        ];
      },
    };
    return chain;
  },
  async del(...keys: string[]) {
    if (down) throw new Error('connection refused');
    for (const k of keys) store.delete(k);
    return keys.length;
  },
  // The route limiter's store: never near its limit here.
  defineCommand() {},
  rateLimit: (...args: unknown[]) => (args.at(-1) as (e: Error | null, r: number[]) => void)(null, [1, 60_000]),
  rateLimitRead: (...args: unknown[]) => (args.at(-1) as (e: Error | null, r: number[]) => void)(null, [1, 60_000]),
  rateLimitDecr: (...args: unknown[]) => (args.at(-1) as (e: Error | null, r: number[]) => void)(null, [0, 0]),
};
const log = pino({ level: 'silent' });
const from = (ip: string, email = 'ana@acme.test') => ({ valkey: { redis }, req: { ip, log }, email }) as unknown as Parameters<typeof countPasswordTry>[0];
const refused = (e: unknown) => e instanceof ApiError && e.def === TOO_MANY_PASSWORD_TRIES;

beforeEach(() => {
  store.clear();
  down = false;
});

describe('wrong passwords for one email', () => {
  it('are let through 10 times from one address, then refused with the minutes to wait', async () => {
    for (let i = 0; i < 10; i++) await countPasswordTry(from('1.1.1.1'));
    await assert.rejects(countPasswordTry(from('1.1.1.1')), (e: unknown) => refused(e) && (e as ApiError).params?.minutes === 10);
    // Someone else's address, and another email from the same one, still work.
    await countPasswordTry(from('2.2.2.2'));
    await countPasswordTry(from('1.1.1.1', 'bo@acme.test'));
  });

  it('are let through 100 times a day from anywhere', async () => {
    for (let i = 0; i < 100; i++) await countPasswordTry(from(`10.0.0.${i}`));
    await assert.rejects(countPasswordTry(from('10.0.1.1')), refused);
  });

  it("don't use up the day when the address is already refused", async () => {
    for (let i = 0; i < 200; i++) await countPasswordTry(from('1.1.1.1')).catch(() => undefined);
    await countPasswordTry(from('2.2.2.2'));
  });

  it('start again after the right password', async () => {
    for (let i = 0; i < 10; i++) await countPasswordTry(from('1.1.1.1'));
    await clearPasswordTries(from('1.1.1.1'));
    await countPasswordTry(from('1.1.1.1'));
  });

  it('let people in when Valkey is down', async () => {
    down = true;
    for (let i = 0; i < 20; i++) await countPasswordTry(from('1.1.1.1'));
    await clearPasswordTries(from('1.1.1.1'));
  });

  it('keep the email and the address out of the keys', async () => {
    await countPasswordTry(from('1.1.1.1'));
    assert.doesNotMatch([...store.keys()].join(), /ana|acme|1\.1\.1\.1/);
  });
});

describe('signing in with a wrong password', () => {
  it('answers the same for an email with an account and one without', async () => {
    const passwordHash = await hashPassword('four quiet green boats');
    const user = { id: '0198a000-0000-7000-8000-000000000001', email: 'ana@acme.test', status: 'active' };
    const series = async (known: boolean) => {
      store.clear();
      const rows = { from: () => rows, where: async () => [{ id: 'a', passwordHash }] };
      const db = { query: { users: { findFirst: async () => (known ? user : undefined) } }, select: () => rows };
      const app: FastifyInstance = await buildApp({ db, valkey: { redis }, log } as unknown as Deps);
      const answers: number[] = [];
      for (let i = 0; i < 12; i++) {
        const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'ana@acme.test', password: 'not the password' } });
        answers.push((res.json() as ApiErrorBody).error.errorId);
      }
      await app.close();
      return answers;
    };
    const known = await series(true);
    assert.deepEqual(known, [...Array<number>(10).fill(10005), 41003, 41003]);
    assert.deepEqual(await series(false), known);
  });
});
