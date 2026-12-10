import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INSTANT_UNUSED_MS, meetingLife, PLATFORM_MEETING_DEFAULTS, toMeetingPolicy, type MeetingSettings } from '@dmeet/contracts';

const NOW = Date.parse('2026-12-09T12:00:00Z');
const at = (msAgo: number) => new Date(NOW - msAgo);
const life = (type: string, status: string, createdMsAgo = 0) => meetingLife({ type, status, createdAt: at(createdMsAgo) }, NOW);

describe('meeting lifetime', () => {
  it('a cancelled meeting is cancelled, whatever its type', () => {
    for (const type of ['instant', 'scheduled', 'personal_room']) assert.equal(life(type, 'cancelled'), 'cancelled');
  });

  it('an instant meeting ends with its session', () => {
    assert.equal(life('instant', 'live'), 'joinable');
    assert.equal(life('instant', 'ended'), 'ended');
  });

  it('an instant meeting nobody started ends after 24 hours, not before', () => {
    assert.equal(life('instant', 'scheduled', INSTANT_UNUSED_MS - 1000), 'joinable');
    assert.equal(life('instant', 'scheduled', INSTANT_UNUSED_MS + 1000), 'ended');
    // Started and still going after a day: still joinable.
    assert.equal(life('instant', 'live', INSTANT_UNUSED_MS * 3), 'joinable');
  });

  it('a personal room and a meeting for later are always joinable', () => {
    for (const status of ['scheduled', 'live', 'ended']) {
      assert.equal(life('personal_room', status, INSTANT_UNUSED_MS * 400), 'joinable');
      assert.equal(life('scheduled', status, INSTANT_UNUSED_MS * 400), 'joinable');
    }
  });
});

describe('meeting policy', () => {
  const row = { id: 'm1', orgId: 'o1', title: 'Standup', passcodeEncrypted: null };
  const settings = (patch: Partial<MeetingSettings>): MeetingSettings => ({ ...PLATFORM_MEETING_DEFAULTS, ...patch });

  it('an open-to-anyone meeting without a passcode can be joined without a ticket', () => {
    const p = toMeetingPolicy(row, settings({}));
    assert.equal(p.ticketRequired, false);
    assert.deepEqual([p.meetingId, p.orgId, p.title], ['m1', 'o1', 'Standup']);
  });

  it('a passcode or a sign-in rule needs a ticket', () => {
    assert.equal(toMeetingPolicy({ ...row, passcodeEncrypted: 'x' }, settings({})).ticketRequired, true);
    assert.equal(toMeetingPolicy(row, settings({ whoCanJoin: 'signed_in' })).ticketRequired, true);
    assert.equal(toMeetingPolicy(row, settings({ whoCanJoin: 'company' })).ticketRequired, true);
  });

  it('instant overrides reach the policy the DMeet server enforces', () => {
    assert.equal(toMeetingPolicy(row, settings({ screenShare: 'hosts', chat: false })).settings.screenShare, 'hosts');
  });
});
