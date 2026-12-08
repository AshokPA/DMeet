import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canAssignRole, createMeetingSchema, permissionsFor, resolveMeetingSettings, PLATFORM_MEETING_DEFAULTS } from '@dmeet/contracts';

describe('roles and permissions', () => {
  it('owners and admins manage the company; members create meetings; guests get nothing', () => {
    assert.ok(permissionsFor('owner').includes('members.manage'));
    assert.ok(permissionsFor('admin').includes('org.settings'));
    assert.deepEqual(permissionsFor('member').sort(), ['insights.view_own', 'meetings.create', 'members.view']);
    assert.deepEqual(permissionsFor('guest'), []);
  });

  it('only platform admins see the platform', () => {
    assert.ok(!permissionsFor('owner').includes('platform.view'));
    assert.ok(permissionsFor(null, 'superadmin').includes('platform.view'));
  });

  it('admins cannot make or change owners', () => {
    assert.equal(canAssignRole('admin', 'member', 'owner'), false);
    assert.equal(canAssignRole('admin', 'owner', 'member'), false);
    assert.equal(canAssignRole('admin', 'member', 'admin'), true);
    assert.equal(canAssignRole('owner', 'admin', 'owner'), true);
    assert.equal(canAssignRole('member', 'guest', 'member'), false);
  });
});

describe('meeting settings', () => {
  it('meeting values win over company defaults, which win over the platform', () => {
    const s = resolveMeetingSettings({ waitingRoom: false, chat: false }, { chat: true });
    assert.equal(s.waitingRoom, false);
    assert.equal(s.chat, true);
    assert.equal(s.maxParticipants, PLATFORM_MEETING_DEFAULTS.maxParticipants);
  });

  it('a scheduled meeting needs a start time; an instant one does not', () => {
    assert.equal(createMeetingSchema.safeParse({ type: 'scheduled', title: 'Sync' }).success, false);
    assert.equal(createMeetingSchema.safeParse({ type: 'scheduled', title: 'Sync', startAt: '2026-12-06T10:00:00.000Z' }).success, true);
    assert.equal(createMeetingSchema.safeParse({ type: 'instant', title: 'Now' }).success, true);
  });
});
