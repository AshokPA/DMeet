import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ADMIN_PERMISSIONS,
  canEditRole,
  canGrantRole,
  COMPANY_PERMISSIONS,
  createMeetingSchema,
  createRoleSchema,
  EMPLOYEE_DEFAULT_PERMISSIONS,
  isReservedRoleName,
  legacyRole,
  PERMISSION_AREAS,
  permissionsFor,
  PLATFORM_MEETING_DEFAULTS,
  resolveMeetingSettings,
  type Permission,
} from '@dmeet/contracts';

const owner = { isOwner: true, roleKey: 'admin', rolePermissions: [] };
const admin = { isOwner: false, roleKey: 'admin', rolePermissions: [] };
const employee = { isOwner: false, roleKey: 'employee', rolePermissions: [...EMPLOYEE_DEFAULT_PERMISSIONS] };
const sorted = (list: readonly string[]) => [...list].sort();

describe('permissionsFor', () => {
  it('the owner gets every company permission, but no DMeet staff permission', () => {
    assert.deepEqual(sorted(permissionsFor(owner)), sorted(COMPANY_PERMISSIONS));
    assert.ok(!permissionsFor(owner).includes('platform.view'));
    assert.ok(!permissionsFor(owner).includes('platform.manage'));
    assert.ok(!permissionsFor(admin).includes('platform.manage'));
  });

  it('Admin gets every company permission, including ones added later (computed, never stored)', () => {
    assert.deepEqual(sorted(permissionsFor(admin)), sorted(COMPANY_PERMISSIONS));
    assert.deepEqual(sorted(ADMIN_PERMISSIONS), sorted(COMPANY_PERMISSIONS));
    assert.ok(permissionsFor(admin).includes('roles.manage'));
  });

  it('Employee gets its stored list, without unknown strings or platform.view', () => {
    assert.deepEqual(sorted(permissionsFor(employee)), ['insights.view_own', 'meetings.create', 'members.view']);
    const tampered = { isOwner: false, roleKey: 'employee', rolePermissions: ['meetings.create', 'platform.view', 'chat.everything'] };
    assert.deepEqual(permissionsFor(tampered), ['meetings.create']);
  });

  it('a role with no permissions (an old guest) gets nothing; no membership gets nothing', () => {
    assert.deepEqual(permissionsFor({ isOwner: false, roleKey: null, rolePermissions: [] }), []);
    assert.deepEqual(permissionsFor(null), []);
  });

  it('platform_admin adds platform.view and platform.manage, which no company role can hold', () => {
    assert.deepEqual(sorted(permissionsFor(null, 'platform_admin')), ['platform.manage', 'platform.view']);
    assert.ok(permissionsFor(employee, 'platform_admin').includes('platform.manage'));
    assert.ok(!(COMPANY_PERMISSIONS as readonly string[]).includes('platform.view'));
    assert.ok(!(COMPANY_PERMISSIONS as readonly string[]).includes('platform.manage'));
    const tampered = { isOwner: false, roleKey: 'employee', rolePermissions: ['platform.manage'] };
    assert.deepEqual(permissionsFor(tampered), []);
  });

  it('the legacy role field: owner, then admin, else member', () => {
    assert.equal(legacyRole(true, 'admin'), 'owner');
    assert.equal(legacyRole(false, 'admin'), 'admin');
    assert.equal(legacyRole(false, 'employee'), 'member');
    assert.equal(legacyRole(false, null), 'member');
  });
});

describe('canGrantRole', () => {
  const adminPerms = permissionsFor(admin);
  const lead: Permission[] = ['meetings.create', 'members.view', 'members.manage'];
  const base = { actorIsOwner: false, targetIsOwner: false, targetIsSelf: false };

  it('an admin may grant any role, Admin included, and take it away again', () => {
    assert.equal(canGrantRole({ ...base, actorPermissions: adminPerms, currentRolePermissions: EMPLOYEE_DEFAULT_PERMISSIONS, newRolePermissions: ADMIN_PERMISSIONS }), true);
    assert.equal(canGrantRole({ ...base, actorPermissions: adminPerms, currentRolePermissions: ADMIN_PERMISSIONS, newRolePermissions: EMPLOYEE_DEFAULT_PERMISSIONS }), true);
  });

  it('without insights.view_all you can neither grant a role that has it nor move someone who has it', () => {
    const withAll = ['meetings.create', 'insights.view_all'];
    assert.equal(canGrantRole({ ...base, actorPermissions: lead, currentRolePermissions: ['meetings.create'], newRolePermissions: withAll }), false);
    assert.equal(canGrantRole({ ...base, actorPermissions: lead, currentRolePermissions: withAll, newRolePermissions: ['meetings.create'] }), false);
    assert.equal(canGrantRole({ ...base, actorPermissions: lead, currentRolePermissions: ['members.view'], newRolePermissions: ['meetings.create'] }), true);
  });

  it('nobody changes themselves or the owner; nobody without members.manage changes anyone', () => {
    const any = { currentRolePermissions: [], newRolePermissions: [] };
    assert.equal(canGrantRole({ ...base, ...any, actorPermissions: adminPerms, targetIsSelf: true }), false);
    assert.equal(canGrantRole({ ...base, ...any, actorPermissions: adminPerms, targetIsOwner: true }), false);
    assert.equal(canGrantRole({ ...base, ...any, actorIsOwner: true, actorPermissions: adminPerms, targetIsSelf: true }), false);
    assert.equal(canGrantRole({ ...base, ...any, actorPermissions: ['members.view'] }), false);
  });
});

describe('canEditRole', () => {
  it('Admin is locked, even for the owner', () => {
    const input = { actorPermissions: permissionsFor(owner), roleKey: 'admin', currentPermissions: ADMIN_PERMISSIONS, nextPermissions: [] };
    assert.equal(canEditRole({ ...input, actorIsOwner: true }), false);
    assert.equal(canEditRole({ ...input, actorIsOwner: false }), false);
  });

  it('Employee can be edited within your own permissions', () => {
    const mine: Permission[] = ['roles.manage', 'meetings.create', 'insights.view_own', 'members.view'];
    const edit = (next: string[]) =>
      canEditRole({ actorIsOwner: false, actorPermissions: mine, roleKey: 'employee', currentPermissions: EMPLOYEE_DEFAULT_PERMISSIONS, nextPermissions: next });
    assert.equal(edit(['meetings.create']), true);
    assert.equal(edit([...EMPLOYEE_DEFAULT_PERMISSIONS, 'audit.view']), false);
  });

  it('needs roles.manage (or the owner seat)', () => {
    const input = { roleKey: null, currentPermissions: [], nextPermissions: ['meetings.create'] };
    assert.equal(canEditRole({ ...input, actorIsOwner: false, actorPermissions: ['meetings.create', 'members.manage'] }), false);
    assert.equal(canEditRole({ ...input, actorIsOwner: true, actorPermissions: [] }), true);
  });
});

describe('permission areas', () => {
  it('every company permission is in exactly one area (guards future chat entries)', () => {
    for (const p of COMPANY_PERMISSIONS) {
      const areas = Object.values(PERMISSION_AREAS).filter((a) => (a.permissions as readonly string[]).includes(p));
      assert.equal(areas.length, 1, `${p} is in ${areas.length} areas`);
    }
    const listed = Object.values(PERMISSION_AREAS).flatMap((a) => a.permissions as readonly string[]);
    assert.ok(!listed.includes('platform.view'));
  });
});

describe('role names', () => {
  it('reserved role names are refused, ignoring case and spaces, in English and Arabic', () => {
    for (const name of ['Admin', ' employee ', 'Super  Admin', 'OWNER', 'Platform admin', 'المسؤول الأعلى', 'موظف']) assert.equal(isReservedRoleName(name), true, name);
    assert.equal(isReservedRoleName('Team lead'), false);
  });

  it('a role is 1–40 characters with each permission once, and never platform.view', () => {
    assert.equal(createRoleSchema.safeParse({ name: 'Team lead', permissions: ['meetings.create', 'insights.view_all'] }).success, true);
    assert.equal(createRoleSchema.safeParse({ name: '', permissions: [] }).success, false);
    assert.equal(createRoleSchema.safeParse({ name: 'x'.repeat(41), permissions: [] }).success, false);
    assert.equal(createRoleSchema.safeParse({ name: 'Twice', permissions: ['meetings.create', 'meetings.create'] }).success, false);
    assert.equal(createRoleSchema.safeParse({ name: 'Staff', permissions: ['platform.view'] }).success, false);
    assert.equal(createRoleSchema.safeParse({ name: 'Staff', permissions: ['platform.manage'] }).success, false);
  });
});

describe('meeting settings', () => {
  it('meeting values win over company defaults, which win over the platform', () => {
    const s = resolveMeetingSettings({ waitingRoom: false, chat: false }, { chat: true });
    assert.equal(s.waitingRoom, false);
    assert.equal(s.chat, true);
    assert.equal(s.maxParticipants, PLATFORM_MEETING_DEFAULTS.maxParticipants);
  });

  it('a scheduled meeting without a start time is a meeting for later', () => {
    assert.equal(createMeetingSchema.safeParse({ type: 'scheduled', title: 'Sync' }).success, true);
    assert.equal(createMeetingSchema.safeParse({ type: 'scheduled', title: 'Sync', startAt: '2026-12-06T10:00:00.000Z' }).success, true);
    assert.equal(createMeetingSchema.safeParse({ type: 'instant', title: 'Now' }).success, true);
  });
});
