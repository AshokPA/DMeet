import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createMeetingSchema, MAX_INVITEES, updateMeetingSchema } from '@dmeet/contracts';
import { diffInvitees, normalizeInvitees } from '../src/lib/invitees.js';

describe('meeting invitees', () => {
  it('a new list is applied as a diff, so untouched rows (and later RSVPs) stay', () => {
    assert.deepEqual(diffInvitees(['a@x.test', 'b@x.test'], ['b@x.test', 'c@x.test']), { added: ['c@x.test'], removed: ['a@x.test'] });
    assert.deepEqual(diffInvitees(['a@x.test'], ['A@x.test']), { added: [], removed: [] });
    assert.deepEqual(diffInvitees([], []), { added: [], removed: [] });
  });

  it('the organizer and co-hosts are dropped from the invitees', () => {
    assert.deepEqual(normalizeInvitees(['boss@x.test', 'cohost@x.test', 'guest@y.test'], ['Boss@x.test', 'cohost@x.test']), ['guest@y.test']);
  });

  it('emails are lower-cased and kept once', () => {
    assert.deepEqual(normalizeInvitees(['Ann@X.test', 'ann@x.test ', ' ANN@x.TEST'], []), ['ann@x.test']);
  });

  it(`at most ${MAX_INVITEES} invitees per meeting`, () => {
    const emails = (n: number) => Array.from({ length: n }, (_, i) => `p${i}@x.test`);
    assert.equal(createMeetingSchema.safeParse({ type: 'scheduled', title: 'All hands', invitees: emails(MAX_INVITEES) }).success, true);
    assert.equal(createMeetingSchema.safeParse({ type: 'scheduled', title: 'All hands', invitees: emails(MAX_INVITEES + 1) }).success, false);
    assert.equal(updateMeetingSchema.safeParse({ invitees: emails(MAX_INVITEES + 1) }).success, false);
    assert.throws(() => normalizeInvitees(emails(MAX_INVITEES + 1), []), /at most/);
  });
});
