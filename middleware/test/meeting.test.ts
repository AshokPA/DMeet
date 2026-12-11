import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import pino from 'pino';
import { PLATFORM_MEETING_DEFAULTS, type MeetingPolicy } from '@dmeet/contracts';
import { RequestError } from '../src/errors.js';
import type { MediaConnection, MediaHandle } from '../src/media/client.js';
import { Meeting } from '../src/meetings/meeting.js';
import { ANONYMOUS, type Identity } from '../src/meetings/participant.js';
import type { ClientConnection } from '../src/signaling/client-connection.js';
import { handleRequest } from '../src/signaling/handlers.js';

/** A media server that says yes to everything: enough to test the meeting's own rules. */
let nextFeed = 1;
function fakeHandle(): MediaHandle {
  const h = new EventEmitter() as unknown as MediaHandle & EventEmitter;
  Object.assign(h, {
    message: async (body: Record<string, unknown>) => ({ data: body.request === 'join' ? { id: nextFeed++, private_id: 1 } : {} }),
    trickle: async () => undefined,
    detach: async () => undefined,
  });
  return h;
}
const media = {
  createSession: async () => {
    const s = new EventEmitter();
    return Object.assign(s, { attach: async () => fakeHandle(), destroy: async () => undefined });
  },
} as unknown as MediaConnection;

type Sent = { event: string; data: unknown };
function fakeClient(): ClientConnection & { sent: Sent[] } {
  const sent: Sent[] = [];
  return {
    id: `c${Math.random()}`,
    sent,
    userAgent: null,
    ipHash: null,
    isClosed: false,
    joinedAs: null,
    meeting: null,
    participant: null,
    waitingIn: null,
    attach(meeting: Meeting, participant: unknown) {
      Object.assign(this, { meeting, participant });
    },
    detach() {},
    setWaiting() {},
    clearWaiting() {},
    send(event: string, data: unknown) {
      sent.push({ event, data });
    },
    sendRaw(text: string) {
      const { event, data } = JSON.parse(text) as Sent;
      sent.push({ event, data });
    },
    close() {},
  } as unknown as ClientConnection & { sent: Sent[] };
}

/** Every meeting comes from the DMeet API, so it has a policy: here open to anyone, no waiting room. */
const POLICY: MeetingPolicy = { meetingId: 'm-1', orgId: 'o-1', title: 'Test', ticketRequired: false, settings: { ...PLATFORM_MEETING_DEFAULTS, waitingRoom: false } };
/** The organizer joins with a host ticket. */
const HOST: Identity = { ...ANONYMOUS, kind: 'member', userId: 'u-host', orgId: 'o-1', joinMethod: 'ticket', bypassLobby: true, ticketRole: 'host' };

function newMeeting(policy: MeetingPolicy = POLICY) {
  const control = fakeHandle();
  const m = new Meeting('test-room', { media, control: () => control, log: pino({ level: 'silent' }), onActive() {}, onEmpty() {}, onEnded() {} });
  m.applyPolicy(policy);
  return m;
}
const joinParams = (displayName: string) => ({ meetingId: 'test-room', displayName, micMuted: true, cameraOff: true });

/** The first person in is the organizer (host ticket); the rest join with the link. */
async function join(m: Meeting, name: string, identity?: Identity) {
  identity ??= m.participantCount === 0 ? HOST : undefined;
  const client = fakeClient();
  const result = await m.join(client, joinParams(name) as never, identity);
  assert.equal(result.status, 'joined');
  return { client, self: (result as { self: { id: string; role: string } }).self };
}

const rejectsWith = (p: Promise<unknown> | (() => unknown), code: string, errorId: number) =>
  assert.rejects(
    async () => (typeof p === 'function' ? p() : p),
    (err: unknown) => err instanceof RequestError && err.code === code && err.errorId === errorId,
  );

describe('Meeting', () => {
  it('makes the organizer (host ticket) host and the next a participant', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    const b = await join(m, 'Ben');
    assert.equal(a.self.role, 'host');
    assert.equal(b.self.role, 'participant');
    assert.ok(
      a.client.sent.some((s) => s.event === 'participant-joined'),
      'the host hears about Ben',
    );
  });

  it('lets only the host change roles, and handing over host makes the old host a co-host', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    const b = await join(m, 'Ben');
    const ana = a.client.participant!;
    const ben = b.client.participant!;
    await rejectsWith(() => m.setRole(ben, ana.id, 'participant'), 'forbidden', 21004);
    m.setRole(ana, ben.id, 'host');
    assert.equal(ben.role, 'host');
    assert.equal(ana.role, 'cohost');
  });

  it('does not let a co-host remove the host', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    const b = await join(m, 'Ben');
    const ana = a.client.participant!;
    const ben = b.client.participant!;
    m.setRole(ana, ben.id, 'cohost');
    await rejectsWith(m.removeByHost(ben, ana.id), 'forbidden', 21204);
  });

  it('refuses joins when locked, and after the meeting ended', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    m.setLocked(true);
    await rejectsWith(m.join(fakeClient(), joinParams('Eve') as never), 'meeting-locked', 20005);
    await m.end(a.client.participant!);
    await rejectsWith(m.join(fakeClient(), joinParams('Eve') as never), 'meeting-ended', 20002);
  });

  it('refuses chat and reactions from participants with their own error ids when the meeting turns them off', async () => {
    const m = newMeeting({ ...POLICY, settings: { ...POLICY.settings, chat: false, reactions: false } });
    const a = await join(m, 'Ana');
    const b = await join(m, 'Ben');
    const ben = b.client.participant!;
    await rejectsWith(() => m.sendChat(ben, 'hi', null), 'forbidden', 21101);
    await rejectsWith(() => m.sendReaction(ben, '👍'), 'forbidden', 21102);
    // Hosts and co-hosts can still post, for example an announcement everyone reads.
    m.sendChat(a.client.participant!, 'Q&A after the talk', null);
    m.sendReaction(a.client.participant!, '👍');
  });

  it('sends newcomers to the waiting room when it is on, and the host can admit them', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    m.setWaitingRoom(true);
    const guest = fakeClient();
    const result = await m.join(guest, joinParams('Gus') as never);
    assert.deepEqual(result, { status: 'waiting', reason: 'lobby' });
    const waiting = a.client.sent.filter((s) => s.event === 'waiting-room-updated').at(-1)?.data as { waiting: { id: string }[] };
    assert.equal(waiting.waiting.length, 1);
    await m.admit(a.client.participant!, waiting.waiting[0]!.id);
    assert.ok(guest.sent.some((s) => s.event === 'admitted'));
    assert.equal(m.participantCount, 2);
  });

  it('keeps private chat between the two people', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    m.sendChat(a.client.participant!, 'psst', b.self.id);
    assert.ok(b.client.sent.some((s) => s.event === 'chat'));
    assert.ok(!c.client.sent.some((s) => s.event === 'chat'));
  });
});

describe('spotlight', () => {
  const spotlightOf = (client: { sent: Sent[] }) => client.sent.filter((s) => s.event === 'meeting-updated').map((s) => (s.data as { spotlight: string[] }).spotlight);
  const member = (userId: string): Identity => ({ kind: 'member', userId, orgId: null, joinMethod: 'ticket', bypassLobby: true, ticketRole: null });

  it('is for hosts and co-hosts only, checked on the server', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    const b = await join(m, 'Ben');
    await rejectsWith(handleRequest(b.client, 'set-spotlight', { participantId: a.self.id, on: true }), 'forbidden', 21002);
    await rejectsWith(handleRequest(b.client, 'clear-spotlight', {}), 'forbidden', 21002);
    await handleRequest(a.client, 'set-spotlight', { participantId: b.self.id, on: true });
    assert.deepEqual(m.info().spotlight, [b.self.id]);
  });

  it('refuses someone who is not in the meeting, including the waiting room', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    const ana = a.client.participant!;
    await rejectsWith(() => m.setSpotlight(ana, 'nobody', true), 'not-found', 21201);
    m.setWaitingRoom(true);
    await m.join(fakeClient(), joinParams('Gus') as never);
    const waiting = a.client.sent.filter((s) => s.event === 'waiting-room-updated').at(-1)?.data as { waiting: { id: string }[] };
    await rejectsWith(() => m.setSpotlight(ana, waiting.waiting[0]!.id, true), 'not-found', 21201);
    assert.deepEqual(m.info().spotlight, []);
  });

  it('holds one person: a new spotlight replaces the old one, and only changes are broadcast', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    const ana = a.client.participant!;
    m.setSpotlight(ana, b.self.id, true);
    m.setSpotlight(ana, b.self.id, true); // again: nothing new
    m.setSpotlight(ana, c.self.id, true);
    m.setSpotlight(ana, b.self.id, false); // not spotlighted any more: no-op
    m.setSpotlight(ana, c.self.id, false);
    m.clearSpotlight(ana); // already empty: no-op
    assert.deepEqual(spotlightOf(b.client), [[b.self.id], [c.self.id], []]);
  });

  it('is in the join result, so late joiners see it', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    const b = await join(m, 'Ben');
    m.setSpotlight(a.client.participant!, b.self.id, true);
    const late = await m.join(fakeClient(), joinParams('Dee') as never);
    assert.equal(late.status, 'joined');
    assert.deepEqual((late as { meeting: { spotlight: string[] } }).meeting.spotlight, [b.self.id]);
  });

  it('clear removes everyone', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    const b = await join(m, 'Ben');
    m.setSpotlight(a.client.participant!, b.self.id, true);
    m.clearSpotlight(a.client.participant!);
    assert.deepEqual(spotlightOf(a.client).at(-1), []);
  });

  it('goes when the person leaves or is removed, and everyone hears it', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    const ana = a.client.participant!;
    m.setSpotlight(ana, b.self.id, true);
    await m.leave(b.client.participant!);
    assert.deepEqual(m.info().spotlight, []);
    assert.deepEqual(spotlightOf(c.client).at(-1), []);
    m.setSpotlight(ana, c.self.id, true);
    await m.removeByHost(ana, c.self.id);
    assert.deepEqual(m.info().spotlight, []);
    assert.deepEqual(spotlightOf(a.client).at(-1), []);
  });

  it('a signed-in user who leaves and comes back later (same id) is not spotlighted again', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    const b = await join(m, 'Ben', member('user-ben'));
    m.setSpotlight(a.client.participant!, b.self.id, true);
    await m.leave(b.client.participant!);
    const back = await join(m, 'Ben', member('user-ben'));
    assert.equal(back.self.id, b.self.id, 'same participant id');
    assert.deepEqual(m.info().spotlight, []);
  });
});
