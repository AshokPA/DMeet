import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BROADCAST_LIMIT, TokenBucket } from '../src/signaling/rate-limit.js';

describe('TokenBucket', () => {
  it('allows a burst, then refuses until tokens refill', () => {
    let now = 0;
    const bucket = new TokenBucket(2, 3, () => now);
    assert.deepEqual([bucket.take(), bucket.take(), bucket.take(), bucket.take()], [true, true, true, false]);
    now = 499; // 0.998 of a token: still empty
    assert.equal(bucket.take(), false);
    now = 1000; // two a second
    assert.equal(bucket.take(), true);
  });

  it('never stores more than the burst', () => {
    let now = 0;
    const bucket = new TokenBucket(10, 2, () => now);
    now = 60_000;
    assert.deepEqual([bucket.take(), bucket.take(), bucket.take()], [true, true, false]);
  });
});

describe('broadcast limit', () => {
  it('covers spotlight changes, which reach everyone in the meeting', () => {
    for (const method of ['set-spotlight', 'clear-spotlight', 'send-chat']) assert.ok(BROADCAST_LIMIT.methods.has(method), method);
  });

  it('covers the host controls that reach everyone', () => {
    for (const method of ['mute-all', 'remove-participant', 'stop-screen-share', 'set-features', 'lower-all-hands', 'set-chat-blocked'])
      assert.ok(BROADCAST_LIMIT.methods.has(method), method);
  });
});
