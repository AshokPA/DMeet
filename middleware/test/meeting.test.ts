import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import pino from 'pino';
import { RequestError } from '../src/errors.js';
import type { MediaConnection, MediaHandle } from '../src/media/client.js';
import { Meeting } from '../src/meetings/meeting.js';
import type { Identity } from '../src/meetings/participant.js';
import type { ClientConnection } from '../src/signaling/client-connection.js';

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
    close() {},
  } as unknown as ClientConnection & { sent: Sent[] };
}

function newMeeting() {
  const control = fakeHandle();
  return new Meeting('test-room', { media, control: () => control, log: pino({ level: 'silent' }), onActive() {}, onEmpty() {}, onEnded() {} });
}
const joinParams = (displayName: string) => ({ meetingId: 'test-room', displayName, micMuted: true, cameraOff: true });

async function join(m: Meeting, name: string, identity?: Identity) {
  const client = fakeClient();
  const result = await m.join(client, joinParams(name) as never, identity);
  assert.equal(result.status, 'joined');
  return { client, self: (result as { self: { id: string; role: string } }).self };
}

const rejectsWith = (p: Promise<unknown> | (() => unknown), code: string) =>
  assert.rejects(
    async () => (typeof p === 'function' ? p() : p),
    (err: unknown) => err instanceof RequestError && err.code === code,
  );

describe('Meeting', () => {
  it('makes the first person host and the next a participant', async () => {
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
    await rejectsWith(() => m.setRole(ben, ana.id, 'participant'), 'forbidden');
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
    await rejectsWith(m.removeByHost(ben, ana.id), 'forbidden');
  });

  it('refuses joins when locked, and after the meeting ended', async () => {
    const m = newMeeting();
    const a = await join(m, 'Ana');
    m.setLocked(true);
    await rejectsWith(m.join(fakeClient(), joinParams('Eve') as never), 'meeting-locked');
    await m.end(a.client.participant!);
    await rejectsWith(m.join(fakeClient(), joinParams('Eve') as never), 'meeting-ended');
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
