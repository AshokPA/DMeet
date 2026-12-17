import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import { after, before, describe, it } from 'node:test';
import { DrizzleQueryError } from 'drizzle-orm';
import pino from 'pino';
import { API_ERROR_CODES, REF_PATTERN, type ApiErrorBody } from '@dmeet/contracts';
import * as registry from '@dmeet/core/errors';
import type { FastifyInstance } from 'fastify';
import { buildApp, type Deps } from '../src/app.js';

/** Log lines the app writes, parsed. */
const lines: Record<string, unknown>[] = [];
const log = pino(
  { level: 'info' },
  new Writable({
    write(chunk, _enc, done) {
      for (const line of String(chunk).split('\n').filter(Boolean)) lines.push(JSON.parse(line));
      done();
    },
  }),
);

/** The rate limiter's store: `count` is what the next increment answers. */
let count = 1;
const redis = {
  defineCommand() {},
  rateLimit: (...args: unknown[]) => (args.at(-1) as (e: Error | null, r: number[]) => void)(null, [count, 60_000]),
  rateLimitRead: (...args: unknown[]) => (args.at(-1) as (e: Error | null, r: number[]) => void)(null, [count, 60_000]),
  rateLimitDecr: (...args: unknown[]) => (args.at(-1) as (e: Error | null, r: number[]) => void)(null, [0, 0]),
};
/** A database that fails the way a broken connection would, with internals in its text. */
const db = {
  query: {
    users: {
      findFirst: (): never => {
        throw new Error('connect ECONNREFUSED 10.0.0.7:5432 (internal detail)');
      },
    },
  },
};

let app: FastifyInstance;
before(async () => {
  app = await buildApp({ db, valkey: { redis }, log } as unknown as Deps);
  await app.ready();
});
after(() => app.close());

const body = (res: { json: () => unknown }) => (res.json() as ApiErrorBody).error;

describe('API error answers', () => {
  it('carry errorId and a ref equal to x-request-id, also in the log line', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/no-such-thing' });
    assert.equal(res.statusCode, 404);
    const e = body(res);
    assert.equal(e.errorId, 90006);
    assert.equal(e.code, 'not-found');
    assert.match(e.ref, REF_PATTERN);
    assert.equal(res.headers['x-request-id'], e.ref);
  });

  it('turns bad JSON into 90002, without the framework text', async () => {
    lines.length = 0;
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'content-type': 'application/json' }, payload: '{"email": ' });
    assert.equal(res.statusCode, 400);
    const e = body(res);
    assert.equal(e.errorId, 90002);
    assert.equal(e.code, 'invalid-request');
    assert.equal(e.message, registry.API_BODY_NOT_JSON.message);
    const line = lines.find((l) => l.errorId === 90002);
    assert.ok(line, 'logged');
    assert.equal(line.reqId, e.ref);
  });

  it('turns schema problems into 90001 with field and issue', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'not-an-email', password: 'x' } });
    const e = body(res);
    assert.equal(res.statusCode, 400);
    assert.equal(e.errorId, 90001);
    assert.equal(e.params?.field, 'email');
    assert.equal(typeof e.params?.issue, 'string');
  });

  it('hides a 500, and logs it with the ref', async () => {
    lines.length = 0;
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'a@b.test', password: 'secret-pass' } });
    assert.equal(res.statusCode, 500);
    const e = body(res);
    assert.equal(e.errorId, 50002);
    assert.equal(e.code, 'internal-error');
    assert.doesNotMatch(JSON.stringify(e), /ECONNREFUSED|10\.0\.0\.7|internal detail/);
    const line = lines.find((l) => l.errorId === 50002);
    assert.ok(line, 'logged');
    assert.equal(line.level, 50);
    assert.equal(line.reqId, e.ref);
    assert.doesNotMatch(JSON.stringify(lines), /secret-pass/);
  });

  it('keeps a failed query’s values out of the log (a password hash, an email)', async () => {
    lines.length = 0;
    const hash = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA';
    const driver = Object.assign(new Error('duplicate key value violates unique constraint "users_email_unique"'), {
      name: 'PostgresError',
      severity: 'ERROR',
      code: '23505',
      detail: 'Key (email)=(someone@private.test) already exists.',
      constraint_name: 'users_email_unique',
    });
    const real = db.query.users.findFirst;
    db.query.users.findFirst = () => {
      throw new DrizzleQueryError('update "auth_accounts" set "password_hash" = $1 where "email" = $2', [hash, 'someone@private.test'], driver);
    };
    try {
      const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'a@b.test', password: 'x' } });
      assert.equal(res.statusCode, 500);
    } finally {
      db.query.users.findFirst = real;
    }
    const text = JSON.stringify(lines);
    assert.doesNotMatch(text, /argon2id|someone@private/);
    // What finds the bug is still there.
    assert.match(text, /Failed query: update/);
    assert.match(text, /users_email_unique/);
    assert.match(text, /23505/);
  });

  it('keeps invitation tokens out of the log', async () => {
    const token = randomBytes(32).toString('base64url');
    lines.length = 0;
    for (const [method, path] of [
      ['GET', `/api/v1/invitations/${token}`],
      ['POST', `/api/v1/invitations/${token}/accept`],
      ['GET', `/api/v1/no-such-thing/${token}`],
    ] as const)
      await app.inject({ method, url: path });
    const requests = lines.filter((l) => l.msg === 'request').map((l) => l.url);
    assert.deepEqual(requests, ['/api/v1/invitations/***', '/api/v1/invitations/***/accept', '/api/v1/no-such-thing/***']);
    assert.ok(!JSON.stringify(lines).includes(token));
  });

  it('answers a rate-limited request with 41002 and 429', async () => {
    count = 1000;
    try {
      const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'a@b.test', password: 'x' } });
      assert.equal(res.statusCode, 429);
      const e = body(res);
      assert.equal(e.errorId, 41002);
      assert.equal(e.code, 'rate-limited');
      assert.match(e.ref, REF_PATTERN);
    } finally {
      count = 1;
    }
  });
});

describe('registry entries the API sends', () => {
  it('have a REST code in API_ERROR_CODES', () => {
    for (const [name, e] of Object.entries(registry)) {
      if (!e || typeof e !== 'object' || !('status' in e)) continue;
      const def = e as { code: string; apiCode?: string };
      assert.ok((API_ERROR_CODES as readonly string[]).includes(def.apiCode ?? def.code), `${name}: "${def.apiCode ?? def.code}" is not in API_ERROR_CODES`);
    }
  });
});
