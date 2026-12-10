import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import { decodeCursor, encodeCursor, keysetCursor, toPage } from '../src/lib/page.js';
import { ApiError } from '../src/lib/errors.js';

describe('cursor pagination', () => {
  it('round-trips a cursor', () => {
    const c = { t: '2026-12-08 10:00:00.123456+00', id: '0195f1a2-7b3c-7d4e-8f90-123456789abc' };
    assert.deepEqual(decodeCursor(encodeCursor(c), keysetCursor), c);
    assert.equal(decodeCursor(undefined, keysetCursor), null);
  });

  it('turns a bad or tampered cursor into invalid-request (90007)', () => {
    const invalid = (err: unknown) => err instanceof ApiError && err.code === 'invalid-request' && err.errorId === 90007;
    assert.throws(() => decodeCursor('garbage', keysetCursor), invalid);
    assert.throws(() => decodeCursor(encodeCursor({ t: 'x', id: 'not-a-uuid' }), keysetCursor), invalid);
    assert.throws(() => decodeCursor(encodeCursor({ o: -1 }), z.object({ o: z.number().min(0) })), invalid);
  });

  it('builds a page from limit + 1 rows', async () => {
    const rows = [1, 2, 3, 4];
    const full = await toPage(
      rows,
      3,
      (r) => r.map((n) => n * 10),
      (n) => ({ last: n }),
    );
    assert.deepEqual(full.items, [10, 20, 30]);
    assert.deepEqual(decodeCursor(full.nextCursor!, z.object({ last: z.number() })), { last: 3 });
    const last = await toPage(
      [1, 2],
      3,
      (r) => r,
      (n) => n,
    );
    assert.deepEqual(last, { items: [1, 2], nextCursor: null });
  });
});
