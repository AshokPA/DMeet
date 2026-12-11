import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import pino from 'pino';
import type { MediaConnection, MediaHandle } from '../src/media/client.js';
import type { Participant } from '../src/meetings/participant.js';
import type { ClientConnection } from '../src/signaling/client-connection.js';

// Settings are read once, when config.ts loads: a short grace period so the test can wait it out.
process.env.RESUME_GRACE_MS = '80';
const { Meeting } = await import('../src/meetings/meeting.js');

let nextFeed = 500;
let sessionsCreated = 0;
const sentToMedia: Record<string, unknown>[] = [];
function fakeHandle(): MediaHandle {
  const h = new EventEmitter() as unknown as MediaHandle & EventEmitter;
  Object.assign(h, {
    message: async (body: Record<string, unknown>) => {
      sentToMedia.push(body);
      if (body.request === 'join') return { data: { id: nextFeed++, private_id: 1 } };
      if (body.request === 'configure' && body.restart) return { data: { configured: 'ok' }, jsep: { type: 'offer', sdp: 'restart-offer' } };
      return { data: {} };
    },
    trickle: async () => undefined,
    detach: async () => undefined,
  });
  return h;
}
const media = {
  createSession: async () => {
    sessionsCreated++;
    return Object.assign(new EventEmitter(), { attach: async () => fakeHandle(), destroy: async () => undefined });
  },
} as unknown as MediaConnection;

type Sent = { event: string; data: unknown };
function fakeClient() {
  const sent: Sent[] = [];
  const client = {
    id: `c${Math.random()}`,
    sent,
    isClosed: false,
    joinedAs: null,
    attach() {},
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
  };
  return client as unknown as ClientConnection & { sent: Sent[] };
}

type Internals = { participants: Map<string, Participant>; sendSubscriberOffer(p: Participant, jsep: unknown, streams: unknown[] | null): void };
const params = (displayName: string, extra: Record<string, unknown> = {}) => ({ meetingId: 'net-room', displayName, micMuted: false, cameraOff: false, ...extra }) as never;
const tick = () => new Promise((r) => setImmediate(r));

async function setup() {
  const control = fakeHandle();
  const m = new Meeting('net-room', { media, control: () => control, log: pino({ level: 'silent' }), onActive() {}, onEmpty() {}, onEnded() {} });
  const anaClient = fakeClient();
  const benClient = fakeClient();
  const ana = (await m.join(anaClient, params('Ana'))) as { self: { id: string }; resumeToken: string };
  await m.join(benClient, params('Ben'));
  const internals = m as unknown as Internals;
  const a = internals.participants.get(ana.self.id)!;
  return { m, internals, a, anaToken: ana.resumeToken, benClient };
}

const updatesAbout = (client: { sent: Sent[] }, id: string) =>
  client.sent.filter((s) => s.event === 'participant-updated' && (s.data as { id: string }).id === id).map((s) => (s.data as { reconnecting: boolean }).reconnecting);
const leftEvents = (client: { sent: Sent[] }) => client.sent.filter((s) => s.event === 'participant-left');

describe('network change (socket drops, then comes back)', () => {
  it('keeps them in the meeting, shown as reconnecting, instead of leaving', async () => {
    const { m, a, benClient } = await setup();
    m.onClientClosed(a, 1006);
    assert.deepEqual(updatesAbout(benClient, a.id), [true]);
    assert.equal(leftEvents(benClient).length, 0);
    assert.ok(a.media, 'media kept');
  });

  it('back with keepMedia: same person, same media, no new media session', async () => {
    const { m, a, anaToken, benClient } = await setup();
    const feed = a.media!.feedId;
    m.onClientClosed(a, 1006);
    const before = sessionsCreated;
    const result = (await m.join(fakeClient(), params('Ana', { resumeToken: anaToken, keepMedia: true }))) as { mediaKept: boolean; self: { id: string } };
    assert.equal(result.mediaKept, true);
    assert.equal(result.self.id, a.id);
    assert.equal(sessionsCreated, before);
    assert.equal(a.media!.feedId, feed);
    assert.deepEqual(updatesAbout(benClient, a.id), [true, false]);
    assert.equal(leftEvents(benClient).length, 0);
  });

  it('back from a new page (no keepMedia): same person, new media', async () => {
    const { m, a, anaToken } = await setup();
    m.onClientClosed(a, 1006);
    const before = sessionsCreated;
    const result = (await m.join(fakeClient(), params('Ana', { resumeToken: anaToken }))) as { mediaKept: boolean; self: { id: string } };
    assert.equal(result.mediaKept, false);
    assert.equal(result.self.id, a.id);
    assert.equal(sessionsCreated, before + 1);
  });

  it('leaves for good when they are not back within the grace period', async () => {
    const { m, a, benClient } = await setup();
    m.onClientClosed(a, 1006);
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(leftEvents(benClient).length, 1);
    assert.equal(a.media, null);
  });

  it('sends again an offer they missed while away', async () => {
    const { m, internals, a, anaToken } = await setup();
    m.onClientClosed(a, 1006);
    internals.sendSubscriberOffer(a, { type: 'offer', sdp: 'missed-offer' }, []);
    const client = fakeClient();
    await m.join(client, params('Ana', { resumeToken: anaToken, keepMedia: true }));
    await tick();
    assert.deepEqual(
      client.sent.filter((s) => s.event === 'subscriber-offer').map((s) => (s.data as { sdp: string }).sdp),
      ['missed-offer'],
    );
  });

  it('restart-ice: an ICE-restart offer with the same streams; queued while a renegotiation runs', async () => {
    const { m, a, anaToken } = await setup();
    const client = fakeClient();
    m.onClientClosed(a, 1006);
    await m.join(client, params('Ana', { resumeToken: anaToken, keepMedia: true }));
    await tick();
    a.media!.subscriber = fakeHandle();
    a.sub.lastStreams = [{ type: 'video', feed_id: 1, feed_mid: '1', mid: 0 }];
    a.sub.busy = true;
    m.restartSubscriberIce(a);
    assert.equal(a.sub.restart, true, 'waits for the running renegotiation');
    a.sub.busy = false;
    sentToMedia.length = 0;
    m.restartSubscriberIce(a);
    await tick();
    assert.ok(sentToMedia.some((b) => b.request === 'configure' && b.restart === true));
    const offer = client.sent.filter((s) => s.event === 'subscriber-offer').at(-1)?.data as { sdp: string; streams: { mid: string }[] };
    assert.equal(offer.sdp, 'restart-offer');
    assert.deepEqual(
      offer.streams.map((s) => s.mid),
      ['0'],
    );
  });
});

describe('spotlight across a dropped connection', () => {
  async function spotlightBen() {
    const s = await setup();
    const ben = [...s.internals.participants.values()].find((p) => p.displayName === 'Ben')!;
    s.m.setSpotlight(s.a, ben.id, true);
    return { ...s, ben, anaClient: s.a.client as unknown as { sent: Sent[] } };
  }
  const lastSpotlight = (client: { sent: Sent[] }) => (client.sent.filter((e) => e.event === 'meeting-updated').at(-1)?.data as { spotlight: string[] } | undefined)?.spotlight;

  it('a resume in place gets the current spotlight', async () => {
    const { m, a, anaToken, ben } = await spotlightBen();
    m.onClientClosed(a, 1006);
    const result = (await m.join(fakeClient(), params('Ana', { resumeToken: anaToken, keepMedia: true }))) as { meeting: { spotlight: string[] } };
    assert.deepEqual(result.meeting.spotlight, [ben.id]);
  });

  it('stays while the spotlighted person is reconnecting, and goes when they do not come back', async () => {
    const { m, ben, anaClient } = await spotlightBen();
    m.onClientClosed(ben, 1006);
    assert.deepEqual(m.info().spotlight, [ben.id], 'kept while reconnecting');
    await new Promise((r) => setTimeout(r, 150));
    assert.deepEqual(m.info().spotlight, []);
    assert.deepEqual(lastSpotlight(anaClient), []);
  });

  it('stays while their seat is kept, back when they rejoin, and goes when the seat expires', async () => {
    const { m, ben, anaClient } = await spotlightBen();
    const token = ben.resumeToken;
    ben.media = null; // no media to keep: they get a seat to come back to instead
    m.onClientClosed(ben, 1006);
    assert.deepEqual(m.info().spotlight, [ben.id], 'kept in the seat');
    const back = (await m.join(fakeClient(), params('Ben', { resumeToken: token }))) as { self: { id: string }; meeting: { spotlight: string[] } };
    assert.equal(back.self.id, ben.id);
    assert.deepEqual(back.meeting.spotlight, [ben.id]);

    const again = [...(m as unknown as Internals).participants.values()].find((p) => p.displayName === 'Ben')!;
    again.media = null;
    m.onClientClosed(again, 1006);
    await new Promise((r) => setTimeout(r, 150));
    assert.deepEqual(m.info().spotlight, []);
    assert.deepEqual(lastSpotlight(anaClient), []);
  });
});

describe('host controls across a dropped connection', () => {
  async function withBen() {
    const s = await setup();
    const ben = [...s.internals.participants.values()].find((p) => p.displayName === 'Ben')!;
    ben.streams = [{ mid: '0', kind: 'audio', source: 'microphone' }];
    return { ...s, ben, benToken: ben.resumeToken };
  }

  it('a hard-muted person resuming in place with micMuted false stays muted and moderated', async () => {
    const { m, a, ben, benToken } = await withBen();
    await m.muteAll(a, false);
    m.onClientClosed(ben, 1006);
    const client = fakeClient();
    const result = (await m.join(client, params('Ben', { resumeToken: benToken, keepMedia: true, micMuted: false }))) as { self: { micMuted: boolean } };
    assert.equal(result.self.micMuted, true);
    assert.equal(ben.moderated.audio, true);
    await tick();
    assert.ok(client.sent.some((s) => s.event === 'muted-by-host'));
  });

  it('a soft-muted (moderated) person resuming in place is told they are muted', async () => {
    const { m, a, ben, benToken } = await withBen();
    await m.muteParticipant(a, ben.id);
    m.onClientClosed(ben, 1006);
    const client = fakeClient();
    const result = (await m.join(client, params('Ben', { resumeToken: benToken, keepMedia: true, micMuted: false }))) as { self: { micMuted: boolean } };
    assert.equal(result.self.micMuted, true);
    await tick();
    assert.ok(client.sent.some((s) => s.event === 'muted-by-host'));
  });

  it("a blocked user's resume token gets them nowhere", async () => {
    const { m, a } = await setup();
    const client = fakeClient();
    const dee = (await m.join(client, params('Dee'), { kind: 'member', userId: 'u-dee', orgId: null, joinMethod: 'ticket', bypassLobby: true, ticketRole: null })) as {
      self: { id: string };
      resumeToken: string;
    };
    await m.removeByHost(a, dee.self.id);
    await assert.rejects(
      m.join(fakeClient(), params('Dee', { resumeToken: dee.resumeToken }), {
        kind: 'member',
        userId: 'u-dee',
        orgId: null,
        joinMethod: 'ticket',
        bypassLobby: true,
        ticketRole: null,
      }),
      (err: { errorId?: number }) => err.errorId === 20007,
    );
  });
});
