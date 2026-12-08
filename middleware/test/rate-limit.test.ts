import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TokenBucket } from '../src/signaling/rate-limit.js';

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
