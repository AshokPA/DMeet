import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { galleryLayout } from '../src/lib/gallery-layout';
import { videoQualityFor } from '../src/lib/video-quality';
import { accessStatus } from '../src/hooks/use-meeting-access';
import { isValidMeetingCode, meetingLink, parseMeetingCode } from '../src/lib/meeting-code';
import { usePreferences } from '../src/stores/preferences';
import { useRoomUi } from '../src/stores/room-ui';
import { setPersistStorage } from '../src/stores/storage';
import { portalPages } from '../src/lib/portal-access';
import { describeError } from '@dmeet/i18n';
import { errorReference } from '../src/hooks/use-error-details';
import { membershipLabel, roleLabel } from '../src/lib/role-label';
import { meetingPermissions } from '../src/lib/meeting-permissions';
import { permissionsFor, type MeResponse, type Permission } from '@dmeet/contracts';

describe('meeting access', () => {
  it('maps the preview answer to the page to show', () => {
    assert.equal(accessStatus(undefined), 'loading');
    assert.equal(accessStatus({ preview: null }), 'not-found', '404: DMeet never made this code');
    assert.equal(accessStatus({ error: new Error('network-error') }), 'unreachable');
    const preview = {
      code: 'abc-defg-hij',
      type: 'instant',
      title: 'T',
      orgName: 'O',
      ownerName: 'A',
      status: 'ended',
      startAt: null,
      signInRequired: false,
      companyOnly: false,
      passcodeRequired: false,
      isHost: false,
    } as const;
    // An ended meeting is still a real meeting: the page reads preview.status.
    assert.equal(accessStatus({ preview }), 'ready');
  });
});

describe('meeting codes', () => {
  it('rejects codes the server would refuse', () => {
    assert.equal(isValidMeetingCode(''), false);
    assert.equal(isValidMeetingCode('a b'), false);
    assert.equal(isValidMeetingCode('x'.repeat(65)), false);
    assert.equal(isValidMeetingCode('../etc'), false);
  });

  it('reads a code from a bare code or a full link', () => {
    assert.equal(parseMeetingCode('  abc-defg-hij '), 'abc-defg-hij');
    assert.equal(parseMeetingCode('https://meet.example.com/abc-defg-hij?debug=true'), 'abc-defg-hij');
    assert.equal(parseMeetingCode('https://meet.example.com/abc-defg-hij/'), 'abc-defg-hij');
    assert.equal(parseMeetingCode(''), '');
  });

  it('builds links with or without a trailing slash', () => {
    assert.equal(meetingLink('abc', 'https://meet.example.com/'), 'https://meet.example.com/abc');
    assert.equal(meetingLink('a b', 'https://meet.example.com'), 'https://meet.example.com/a%20b');
  });
});

describe('galleryLayout', () => {
  it('handles nothing to show', () => {
    assert.deepEqual(galleryLayout(0, 800, 600, 8, 16 / 9), { columns: 1, tileWidth: 0 });
    assert.deepEqual(galleryLayout(3, 0, 600, 8, 16 / 9), { columns: 1, tileWidth: 0 });
  });

  it('uses one column for one person, limited by height', () => {
    const { columns, tileWidth } = galleryLayout(1, 1600, 450, 8, 16 / 9);
    assert.equal(columns, 1);
    assert.equal(tileWidth, 800);
  });

  it('picks the columns that make tiles largest, and they fit', () => {
    const [count, width, height, gap, aspect] = [4, 1200, 700, 8, 16 / 9];
    const { columns, tileWidth } = galleryLayout(count, width, height, gap, aspect);
    assert.equal(columns, 2);
    const rows = Math.ceil(count / columns);
    assert.ok(columns * tileWidth + gap * (columns - 1) <= width);
    assert.ok(rows * (tileWidth / aspect) + gap * (rows - 1) <= height + 1);
  });
});

describe('video quality for a tile', () => {
  it('picks the smallest camera size that still fills the tile', () => {
    assert.equal(videoQualityFor(200), 'low');
    assert.equal(videoQualityFor(300, 2), 'medium'); // a sharp (2x) screen needs more pixels
    assert.equal(videoQualityFor(640), 'medium');
    assert.equal(videoQualityFor(1100), 'high');
  });
});

describe('pins (room UI)', () => {
  it('holds one pin: pinning another replaces it', () => {
    const ui = useRoomUi.getState();
    ui.reset();
    ui.pin({ participantId: 'ana', source: 'camera' });
    ui.pin({ participantId: 'ben', source: 'screen' });
    assert.deepEqual(useRoomUi.getState().pins, [{ participantId: 'ben', source: 'screen' }]);
    ui.unpin('ben');
    assert.deepEqual(useRoomUi.getState().pins, []);
  });

  it('drops the pin of someone who left or was removed, not of someone reconnecting', () => {
    const ui = useRoomUi.getState();
    ui.reset();
    ui.pin({ participantId: 'ana', source: 'camera' });
    ui.participantLeft('ana', 'disconnected');
    assert.equal(useRoomUi.getState().pins.length, 1);
    ui.participantLeft('ana', 'left');
    assert.equal(useRoomUi.getState().pins.length, 0);
    ui.pin({ participantId: 'ben', source: 'camera' });
    ui.participantLeft('ben', 'removed');
    assert.equal(useRoomUi.getState().pins.length, 0);
  });
});

describe('preferences', () => {
  it('starts in gallery, also when saved data is from before the layout choice existed', async () => {
    const saved = new Map([['dmeet.preferences', JSON.stringify({ state: { theme: 'dark', language: 'en', displayName: 'Ana' }, version: 1 })]]);
    setPersistStorage({ getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => void saved.set(k, v), removeItem: (k) => void saved.delete(k) });
    await usePreferences.persist.rehydrate();
    assert.equal(usePreferences.getState().theme, 'dark', 'the saved data was read');
    assert.equal(usePreferences.getState().layout, 'gallery');
    usePreferences.getState().setLayout('speaker');
    assert.match(saved.get('dmeet.preferences') ?? '', /"layout":"speaker"/);
  });
});

describe('portal pages', () => {
  const me = (permissions: Permission[], orgType: 'company' | 'personal' = 'company', isOwner = false): MeResponse => ({
    user: { id: 'u', email: 'a@acme.test', displayName: 'A', locale: 'en', timezone: null, platformRole: 'none', createdAt: '' },
    memberships: [{ orgId: 'o', orgName: 'Acme', orgSlug: 'acme', orgType, role: 'member', roleRef: null, isOwner, memberId: 'm' }],
    activeOrgId: 'o',
    role: 'member',
    roleRef: null,
    isOwner,
    permissions,
  });
  const pages = (m: MeResponse) => [...portalPages(m)].sort();

  it('a member with no permissions (an old guest) sees Meetings and Profile, and no People', () => {
    assert.deepEqual(pages(me([])), ['meetings', 'profile']);
  });

  it('Employee sees Meetings, Insights, People and Profile', () => {
    assert.deepEqual(pages(me(['meetings.create', 'insights.view_own', 'members.view'])), ['insights', 'meetings', 'people', 'profile']);
  });

  it('Admin also sees Roles, Company and Audit', () => {
    const admin = permissionsFor({ isOwner: false, roleKey: 'admin', rolePermissions: [] });
    assert.deepEqual(pages(me(admin)), ['audit', 'company', 'insights', 'meetings', 'people', 'profile', 'roles']);
  });

  it('a personal workspace has no People, Roles or Audit', () => {
    const owner = permissionsFor({ isOwner: true, roleKey: null, rolePermissions: [] });
    const shown = pages(me(owner, 'personal', true));
    for (const p of ['people', 'roles', 'audit'] as const) assert.ok(!shown.includes(p), p);
    assert.ok(shown.includes('meetings') && shown.includes('company'));
  });

  it('signed out: only Profile', () => {
    assert.deepEqual([...portalPages(null)], ['profile']);
  });
});

describe('roleLabel', () => {
  const t = (key: string) => `t:${key}`;
  it('built-in roles are translated; custom roles keep their name', () => {
    assert.equal(roleLabel({ key: 'admin', name: 'Admin' }, t), 't:roles.admin');
    assert.equal(roleLabel({ key: 'employee', name: 'Employee' }, t), 't:roles.employee');
    assert.equal(roleLabel({ key: null, name: 'Team lead' }, t), 'Team lead');
    assert.equal(roleLabel(null, t), '');
  });
});

describe('membershipLabel', () => {
  const t = (key: string) => `t:${key}`;
  it('the seat holder is Super admin; a personal workspace shows nothing', () => {
    assert.equal(membershipLabel({ orgType: 'company', isOwner: true, roleRef: { key: 'admin', name: 'Admin' } }, t), 't:roles.owner');
    assert.equal(membershipLabel({ orgType: 'company', isOwner: false, roleRef: { key: null, name: 'Guest' } }, t), 'Guest');
    assert.equal(membershipLabel({ orgType: 'personal', isOwner: true, roleRef: null }, t), '');
  });
});

describe('describeError', () => {
  it('tries the id, then its category, then the legacy code, then the generic text', () => {
    const d = describeError({ code: 'meeting-locked', errorId: 20005, ref: '7KQ2M9XD4P' });
    assert.deepEqual(d.keys, ['errors.20005', 'errors.category.20', 'errors.meeting-locked', 'errors.generic']);
    assert.equal(d.errorId, 20005);
    assert.equal(d.ref, '7KQ2M9XD4P');
  });

  it('falls back to the code for an older server, and to the generic text for anything else', () => {
    assert.deepEqual(describeError({ code: 'meeting-locked' }).keys, ['errors.meeting-locked', 'errors.generic']);
    assert.deepEqual(describeError(new Error('boom')).keys, ['errors.generic']);
    assert.deepEqual(describeError(null).keys, ['errors.generic']);
    assert.deepEqual(describeError({ errorId: 'nope', code: 'made-up' }).keys, ['errors.generic']);
  });

  it('passes plain params through and drops the rest', () => {
    const d = describeError({ errorId: 11104, params: { count: 3, nested: { a: 1 } } });
    assert.deepEqual(d.params, { count: 3 });
  });

  it('gives a reference only when there is an id or a ref', () => {
    assert.deepEqual(errorReference({ errorId: 30005 }), { errorId: 30005, ref: undefined });
    assert.equal(errorReference(new Error('x')), undefined);
  });
});

describe('meeting permissions', () => {
  const ALL = { chat: true, reactions: true, screenShare: 'everyone' as const, selfUnmute: true };
  const NONE = { chat: false, reactions: false, screenShare: 'hosts' as const, selfUnmute: false };
  const row = (p: ReturnType<typeof meetingPermissions>) => [p.canUnmute, p.canChat, p.canReact, p.canShare];

  it('limits participants only, as the features say', () => {
    assert.deepEqual(row(meetingPermissions('participant', ALL)), [true, true, true, true]);
    assert.deepEqual(row(meetingPermissions('participant', NONE)), [false, false, false, false]);
    for (const role of ['host', 'cohost'] as const) assert.deepEqual(row(meetingPermissions(role, NONE)), [true, true, true, true], role);
  });

  it('lets a participant a host asked to speak unmute under hard mute, and nothing else', () => {
    assert.deepEqual(row(meetingPermissions('participant', NONE, true)), [true, false, false, false]);
    assert.deepEqual(row(meetingPermissions('participant', ALL, false)), [true, true, true, true]);
  });

  it('a chat block stops a participant chatting, never a host or co-host', () => {
    assert.deepEqual(row(meetingPermissions('participant', ALL, false, true)), [true, false, true, true]);
    for (const role of ['host', 'cohost'] as const) assert.deepEqual(row(meetingPermissions(role, NONE, false, true)), [true, true, true, true], role);
  });

  it('allows everything on an older server (no features, or no selfUnmute)', () => {
    assert.deepEqual(row(meetingPermissions('participant', undefined)), [true, true, true, true]);
    assert.deepEqual(row(meetingPermissions('participant', { chat: true, reactions: true, screenShare: 'everyone' })), [true, true, true, true]);
  });
});
