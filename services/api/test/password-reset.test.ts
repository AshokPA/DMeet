import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import pino from 'pino';
import type { ApiErrorBody, EmailJob, MailState } from '@dmeet/contracts';
import { buildApp, type Deps } from '../src/app.js';

const counters = new Map<string, number>();
let state: MailState | null;
let queued: EmailJob[];
let queueWorks: boolean;

const redis = {
  get: async () => (state ? JSON.stringify({ state }) : null),
  multi() {
    let n = 0;
    const chain = {
      incr: (key: string) => (counters.set(key, (n = (counters.get(key) ?? 0) + 1)), chain),
      expire: () => chain,
      ttl: () => chain,
      exec: async () => [
        [null, n],
        [null, 1],
        [null, 600],
      ],
    };
    return chain;
  },
  // The route limiter's store: never near its limit here.
  defineCommand() {},
  rateLimit: (...args: unknown[]) => (args.at(-1) as (e: Error | null, r: number[]) => void)(null, [1, 60_000]),
};
/** Any use of the database fails the test: asking for a link must not look anything up. */
const noDatabase = new Proxy({}, { get: (_, name) => assert.fail(`the database was used (${String(name)})`) });
/** A database in which no token is found. */
const rows = { from: () => rows, innerJoin: () => rows, where: async () => [] };

async function post(path: string, payload: object, db: unknown = noDatabase) {
  const valkey = { redis, queueEmail: async (job: EmailJob) => queueWorks && queued.push(job) > 0 };
  const app = await buildApp({ db, valkey, log: pino({ level: 'silent' }) } as unknown as Deps);
  const res = await app.inject({ method: 'POST', url: `/api/v1/auth/password/${path}`, payload });
  await app.close();
  return { status: res.statusCode, body: res.body, errorId: res.statusCode >= 400 ? (res.json() as ApiErrorBody).error.errorId : null };
}

beforeEach(() => {
  counters.clear();
  queued = [];
  state = 'ready';
  queueWorks = true;
});

describe('asking for a password reset', () => {
  it('answers 202 and queues one email without looking the account up', async () => {
    assert.deepEqual(await post('forgot', { email: 'Ana@Acme.test ', locale: 'ar' }), { status: 202, body: '', errorId: null });
    const [job] = queued;
    assert.equal(queued.length, 1);
    assert.deepEqual([job?.template, job?.to, job?.locale], ['password-reset', 'ana@acme.test', 'ar']);
    assert.ok(Math.abs(Date.parse(job?.expiresAt ?? '') - Date.now() - 3_600_000) < 5000);
  });

  it('queues at most 3 an hour for one email, and still answers 202', async () => {
    for (let i = 0; i < 5; i++) assert.equal((await post('forgot', { email: 'ana@acme.test' })).status, 202);
    assert.equal(queued.length, 3);
    await post('forgot', { email: 'bo@acme.test' });
    assert.equal(queued.length, 4);
  });

  it('says so when email does not work: off, refused, or a stopped worker', async () => {
    for (const s of ['off', 'rejected', null] as const) {
      state = s;
      assert.equal((await post('forgot', { email: 'ana@acme.test' })).errorId, 50007, String(s));
    }
    state = 'ready';
    queueWorks = false;
    assert.equal((await post('forgot', { email: 'ana@acme.test' })).errorId, 50007);
  });
});

describe('using a reset link', () => {
  it('refuses a token that is not there', async () => {
    const { status, errorId } = await post('reset', { token: 'x'.repeat(43), newPassword: 'four quiet green boats' }, { select: () => rows });
    assert.deepEqual([status, errorId], [404, 10108]);
  });

  it('checks the new password first', async () => {
    assert.equal((await post('reset', { token: 'x'.repeat(43), newPassword: 'too short' })).errorId, 90001);
  });
});
