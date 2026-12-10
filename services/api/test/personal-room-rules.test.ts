import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createMeetingSchema, PERSONAL_ROOM_DEFAULTS, resolveMeetingSettings, updatePersonalRoomSchema } from '@dmeet/contracts';

const updatedAt = '2026-12-09T10:00:00.000Z';

describe('personal room rules', () => {
  it('a personal room is never "company only"', () => {
    assert.equal(updatePersonalRoomSchema.safeParse({ updatedAt, settings: { whoCanJoin: 'company' } }).success, false);
  });

  it('every other option is accepted', () => {
    const settings = {
      whoCanJoin: 'signed_in',
      waitingRoom: false,
      lobbyBypass: 'everyone',
      joinBeforeHost: true,
      muteOnEntry: true,
      videoOffOnEntry: true,
      chat: false,
      screenShare: 'hosts',
      reactions: false,
      maxParticipants: 20,
    } as const;
    assert.equal(updatePersonalRoomSchema.safeParse({ updatedAt, title: 'My room', passcode: 'abc123', settings }).success, true);
    assert.equal(updatePersonalRoomSchema.safeParse({ updatedAt, settings: { whoCanJoin: 'anyone' } }).success, true);
  });

  it('an edit carries the version it was loaded at', () => {
    assert.equal(updatePersonalRoomSchema.safeParse({ title: 'My room' }).success, false);
  });

  it('starts with the waiting room on and join before host off, over workspace defaults that say otherwise', () => {
    const s = resolveMeetingSettings({ waitingRoom: false, joinBeforeHost: true }, PERSONAL_ROOM_DEFAULTS);
    assert.equal(s.waitingRoom, true);
    assert.equal(s.joinBeforeHost, false);
  });

  it('instant meetings take options and a passcode on create', () => {
    const r = createMeetingSchema.safeParse({ type: 'instant', title: 'Now', passcode: 'abc123', settings: { screenShare: 'hosts' }, inPersonalWorkspace: true });
    assert.equal(r.success, true);
    assert.equal(r.success && r.data.settings?.screenShare, 'hosts');
  });
});
