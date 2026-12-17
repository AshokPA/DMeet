import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { pino } from 'pino';
import { Mailbox, type StoredState } from '../src/mail/status.js';

let stored: StoredState | null;
let failure: unknown;
let unpaused: number;
const make = (fixed?: 'off' | 'log' | 'misconfigured') =>
  new Mailbox({
    ...(fixed ? { fixed } : {}),
    verify: async () => {
      if (failure) throw failure;
    },
    read: async () => stored,
    write: async (s) => void (stored = s),
    unpause: async () => void unpaused++,
    log: pino({ level: 'silent' }),
  });
const wrongPassword = Object.assign(new Error('no'), { code: 'EAUTH', responseCode: 535, response: '535 5.7.8 no', command: 'AUTH PLAIN' });
const inFuture = () => Date.parse(stored?.retryAt ?? '') + 1;

beforeEach(() => {
  stored = null;
  failure = undefined;
  unpaused = 0;
});

describe('the mailbox status', () => {
  it('is ready once the mailbox accepts the sign-in, and lets a paused queue go on', async () => {
    await make().check();
    assert.equal(stored?.state, 'ready');
    assert.equal(unpaused, 1);
  });

  it('says what is wrong, and gets better by itself', async () => {
    failure = wrongPassword;
    const mailbox = make();
    await mailbox.check();
    assert.equal(stored?.state, 'rejected');
    failure = undefined;
    await mailbox.tick();
    assert.equal(stored?.state, 'rejected', 'not tried again before its time');
    await mailbox.tick(inFuture());
    assert.equal(stored?.state, 'ready');
  });

  it('keeps since when a problem lasts', async () => {
    failure = Object.assign(new Error('x'), { code: 'ESOCKET' });
    const mailbox = make();
    await mailbox.check();
    stored = { ...(stored as unknown as StoredState), since: '2026-01-01T00:00:00.000Z' };
    await mailbox.tick(inFuture());
    assert.equal(stored.state, 'unreachable');
    assert.equal(stored.since, '2026-01-01T00:00:00.000Z');
  });

  it('tries sending again after the limit, without a sign-in that proves nothing', async () => {
    const mailbox = make();
    await mailbox.problem('limited');
    await mailbox.tick();
    assert.equal(stored?.state, 'limited');
    await mailbox.tick(inFuture());
    assert.equal(stored?.state, 'ready');
  });

  it('stays off without a mailbox', async () => {
    const mailbox = make('off');
    await mailbox.tick();
    await mailbox.tick();
    assert.equal(stored?.state, 'off');
    assert.equal(unpaused, 0);
  });
});
