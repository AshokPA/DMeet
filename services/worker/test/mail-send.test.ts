import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { Redis } from 'ioredis';
import { pino } from 'pino';
import type { EmailJob } from '@dmeet/contracts';
import { Budget } from '../src/mail/budget.js';
import { sendEmail, type QueuedEmail, type SendDeps } from '../src/mail/send.js';
import type { MailSettings } from '../src/mail/settings.js';
import { createMailer } from '../src/mail/transport.js';
import { fakeMailServer } from './lib/smtp.js';

/** The sorted set of sent emails, in memory. */
function fakeRedis() {
  const sent = new Map<string, number>();
  const redis = {
    multi() {
      const results: [null, unknown][] = [];
      const chain = {
        zremrangebyscore: (_k: string, _min: number, max: number) => {
          for (const [m, at] of sent) if (at <= max) sent.delete(m);
          results.push([null, 0]);
          return chain;
        },
        zadd: (_k: string, at: number, m: string) => (sent.set(m, at), results.push([null, 1]), chain),
        zcard: () => (results.push([null, sent.size]), chain),
        pexpire: () => (results.push([null, 1]), chain),
        exec: async () => results,
      };
      return chain;
    },
    zrem: async (_k: string, m: string) => Number(sent.delete(m)),
    zcount: async (_k: string, min: number) => [...sent.values()].filter((at) => at >= min).length,
  };
  return { redis: redis as unknown as Redis, sent };
}

const PASSWORD = 'fake-mailbox-password';
let server: Awaited<ReturnType<typeof fakeMailServer>>;
let lines: string[];
let states: string[];
let tokens = 0;
const closers: (() => unknown)[] = [];

function setUp(options: { port?: number; host?: string; password?: string; dailyLimit?: number } = {}) {
  const settings: MailSettings = {
    host: options.host ?? '127.0.0.1',
    port: options.port ?? server.port,
    user: 'dmeet@example.test',
    password: options.password ?? PASSWORD,
    from: 'dmeet@example.test',
    fromName: 'DMeet',
    dailyLimit: options.dailyLimit ?? 100,
  };
  const mailer = createMailer(settings);
  closers.push(() => mailer.close());
  const { redis, sent } = fakeRedis();
  const deps: SendDeps = {
    setup: { state: 'on', settings },
    mailer,
    mailbox: { works: async () => void states.push('ready'), problem: async (s) => void states.push(s) },
    budget: new Budget(redis, settings.dailyLimit),
    resets: {
      account: async (email) => (email === 'sara@example.test' ? { userId: 'u1' } : null),
      create: async () => `https://meet.example.test/reset-password#token=secret-reset-token-${++tokens}`,
    },
    publicWebUrl: 'https://meet.example.test',
    log: pino({ level: 'trace' }, { write: (line: string) => void lines.push(line) }),
  };
  return { deps, sent };
}

const LINK = 'https://meet.example.test/invite/secret-invitation-token';
let ids = 0;
const queued = (data: EmailJob): QueuedEmail => ({ id: String(++ids), timestamp: Date.now(), data });
const invitation = (extra: Partial<EmailJob> = {}) =>
  queued({ template: 'invitation', to: 'sara@example.test', params: { link: LINK, orgName: 'Acme', inviterName: 'Omar' }, ...extra } as EmailJob);
const passwordChanged = () => queued({ template: 'password-changed', to: 'sara@example.test', params: { at: new Date().toISOString() } });

beforeEach(async () => {
  lines = [];
  states = [];
  server = await fakeMailServer({ password: PASSWORD });
  closers.push(() => server.close());
});
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

describe('sending an email', () => {
  it('sends it once, to its address, with both versions', async () => {
    const { deps, sent } = setUp();
    assert.deepEqual(await sendEmail(invitation(), deps), { do: 'finish', result: 'sent' });
    assert.equal(server.received.length, 1);
    assert.deepEqual(server.received[0]?.to, ['sara@example.test']);
    const raw = server.received[0]?.raw ?? '';
    assert.match(raw, /^Subject: Omar invited you to Acme on DMeet/m);
    assert.match(raw, /^Auto-Submitted: auto-generated/m);
    assert.match(raw, /text\/plain/);
    assert.match(raw, /text\/html/);
    assert.equal(sent.size, 1);
    assert.deepEqual(states, ['ready']);
  });

  it('never writes the address, the link or the password to the log', async () => {
    const { deps } = setUp();
    await sendEmail(invitation(), deps);
    server.refuseNext.push([550, '5.1.1 <sara@example.test> does not exist']);
    await sendEmail(invitation(), deps);
    await sendEmail(invitation(), setUp({ password: 'fake-wrong-password' }).deps);
    assert.ok(lines.length > 0);
    assert.doesNotMatch(lines.join(''), /sara|secret-invitation-token|fake-/);
  });

  it('refuses a mail server elsewhere that offers no encryption', async () => {
    // Another loopback address: to the code it is not this machine.
    const open = await fakeMailServer({ host: '127.0.0.2' });
    closers.push(() => open.close());
    const { deps } = setUp({ host: '127.0.0.2', port: open.port });
    assert.equal((await sendEmail(invitation(), deps)).do, 'retry');
    assert.equal(open.received.length, 0);
    assert.deepEqual(states, ['unreachable']);
  });

  it('pauses everything on a wrong mailbox password, and gives the place back', async () => {
    const { deps, sent } = setUp({ password: 'fake-wrong-password' });
    assert.deepEqual(await sendEmail(invitation(), deps), { do: 'pause', ms: 15 * 60_000, reason: 'rejected' });
    assert.deepEqual(states, ['rejected']);
    assert.equal(sent.size, 0);
  });

  it('tries again after a temporary refusal', async () => {
    const { deps, sent } = setUp();
    const job = invitation();
    server.refuseNext.push([451, '4.3.0 Try again later']);
    assert.deepEqual(await sendEmail(job, deps), { do: 'retry', why: 'temporary 451 4.3.0' });
    assert.equal(sent.size, 0);
    assert.deepEqual(await sendEmail(job, deps), { do: 'finish', result: 'sent' });
  });

  it('gives up on a refused address, but not on the mailbox limit that looks like one', async () => {
    const { deps } = setUp();
    server.refuseNext.push([550, '5.1.1 does not exist'], [550, '5.4.5 Daily user sending limit exceeded']);
    assert.deepEqual(await sendEmail(invitation(), deps), { do: 'finish', result: 'address' });
    assert.deepEqual(await sendEmail(invitation(), deps), { do: 'pause', ms: 60 * 60_000, reason: 'limited' });
    assert.deepEqual(states, ['limited']);
  });

  it('keeps a quarter of the daily limit for password emails', async () => {
    const { deps } = setUp({ dailyLimit: 4 });
    for (let i = 0; i < 3; i++) assert.equal((await sendEmail(invitation(), deps)).do, 'finish');
    assert.equal((await sendEmail(invitation(), deps)).do, 'postpone');
    assert.deepEqual(await sendEmail(passwordChanged(), deps), { do: 'finish', result: 'sent' });
    assert.equal((await sendEmail(passwordChanged(), deps)).do, 'pause');
    assert.equal(server.received.length, 4);
  });

  it('makes a new reset link for every try, and keeps it out of the log', async () => {
    const { deps } = setUp();
    const job = queued({ template: 'password-reset', to: 'sara@example.test' });
    server.refuseNext.push([451, '4.3.0 Try again later']);
    const before = tokens;
    assert.equal((await sendEmail(job, deps)).do, 'retry');
    assert.deepEqual(await sendEmail(job, deps), { do: 'finish', result: 'sent' });
    assert.equal(tokens, before + 2);
    assert.match(server.received[0]?.raw ?? '', new RegExp(`secret-reset-token-${tokens}`));
    assert.doesNotMatch(lines.join(''), /sara|secret-reset-token/);
  });

  it('sends no reset email without an account, and uses nothing of the daily limit', async () => {
    const { deps, sent } = setUp();
    const before = tokens;
    assert.deepEqual(await sendEmail(queued({ template: 'password-reset', to: 'nobody@example.test' }), deps), { do: 'finish', result: 'no_account' });
    assert.deepEqual([server.received.length, sent.size, tokens], [0, 0, before]);
  });

  it('drops an email that is too late', async () => {
    const { deps } = setUp();
    assert.deepEqual(await sendEmail(invitation({ expiresAt: new Date(Date.now() - 1000).toISOString() }), deps), { do: 'finish', result: 'expired' });
    assert.equal(server.received.length, 0);
  });

  it('without a mailbox drops it, and prints the link only on a developer machine', async () => {
    const { deps } = setUp();
    const without = { ...deps, mailer: null, budget: null };
    assert.deepEqual(await sendEmail(invitation(), { ...without, setup: { state: 'off' } }), { do: 'finish', result: 'off' });
    assert.equal(lines.length, 0);
    assert.deepEqual(await sendEmail(invitation(), { ...without, setup: { state: 'log' } }), { do: 'finish', result: 'printed' });
    assert.match(lines.join(''), /secret-invitation-token/);
  });
});
