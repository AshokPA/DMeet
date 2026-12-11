import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import pino from 'pino';
import { PLATFORM_MEETING_DEFAULTS, type MeetingPolicy } from '@dmeet/contracts';
import { RequestError } from '../src/errors.js';
import type { MediaConnection, MediaHandle } from '../src/media/client.js';
import { Meeting } from '../src/meetings/meeting.js';
import { Blocklist, MAX_BLOCKED } from '../src/meetings/moderation.js';
import { ANONYMOUS, Participant, type Identity } from '../src/meetings/participant.js';
import type { ClientConnection } from '../src/signaling/client-connection.js';
import { handleRequest } from '../src/signaling/handlers.js';

/** Everything sent to the media server, in order, across every handle. */
type MediaCall = Record<string, unknown>;
let nextFeed = 1000;
function fakeHandle(log: MediaCall[]): MediaHandle {
  const h = new EventEmitter() as unknown as MediaHandle & EventEmitter;
  Object.assign(h, {
    message: async (body: MediaCall) => {
      log.push(body);
      if (body.request === 'join') return { data: { id: nextFeed++, private_id: 1 } };
      if (body.request === 'configure' && !body.restart && !body.streams) return { data: {}, jsep: { type: 'answer', sdp: 'answer' } };
      return { data: {} };
    },
    trickle: async () => undefined,
    detach: async () => undefined,
  });
  return h;
}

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

const POLICY: MeetingPolicy = { meetingId: 'm-1', orgId: 'o-1', title: 'Test', ticketRequired: false, settings: { ...PLATFORM_MEETING_DEFAULTS, waitingRoom: false } };
const member = (userId: string, ticketRole: Identity['ticketRole'] = null): Identity => ({
  ...ANONYMOUS,
  kind: 'member',
  userId,
  orgId: 'o-1',
  joinMethod: 'ticket',
  bypassLobby: true,
  ticketRole,
});
const HOST = member('u-host', 'host');

type Internals = { participants: Map<string, Participant>; resumable: Map<string, unknown>; syncSubscriptions(p: Participant): Promise<void> };

function setup(policy: MeetingPolicy = POLICY) {
  const calls: MediaCall[] = [];
  const control = fakeHandle(calls);
  const media = {
    createSession: async () => Object.assign(new EventEmitter(), { attach: async () => fakeHandle(calls), destroy: async () => undefined }),
  } as unknown as MediaConnection;
  const m = new Meeting('hc-room', { media, control: () => control, log: pino({ level: 'silent' }), onActive() {}, onEmpty() {}, onEnded() {} });
  m.applyPolicy(policy);
  const moderates = () => calls.filter((c) => c.request === 'moderate');
  return { m, calls, moderates, internals: m as unknown as Internals };
}

const params = (displayName: string, micMuted = true) => ({ meetingId: 'hc-room', displayName, micMuted, cameraOff: true }) as never;

async function join(m: Meeting, name: string, identity: Identity = ANONYMOUS, micMuted = true) {
  const client = fakeClient();
  const result = await m.join(client, params(name, micMuted), identity);
  assert.equal(result.status, 'joined');
  return { client, p: client.participant!, result: result as { self: { micMuted: boolean }; blocked?: unknown[]; meeting: { features: Record<string, unknown> } } };
}

/** Publishes a microphone (mid 0), and the screen (mid 2, 3) when asked, and marks the media up. */
async function publish(m: Meeting, p: Participant, screen = false) {
  const streams = [{ mid: '0', kind: 'audio' as const, source: 'microphone' as const }];
  if (screen) streams.push({ mid: '2', kind: 'video' as const, source: 'screen' as never }, { mid: '3', kind: 'audio' as const, source: 'screen-audio' as never });
  await m.publish(p, 'v=0', streams);
  p.mediaUp = true;
}

const rejectsWith = (p: Promise<unknown> | (() => unknown), errorId: number) =>
  assert.rejects(
    async () => (typeof p === 'function' ? p() : p),
    (err: unknown) => err instanceof RequestError && err.errorId === errorId,
  );
const events = (client: { sent: Sent[] }, name: string) => client.sent.filter((s) => s.event === name).map((s) => s.data);
const tick = () => new Promise((r) => setImmediate(r));

describe('host controls 2: permissions', () => {
  it('every new method is for hosts and co-hosts only', async () => {
    const { m } = setup();
    await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    const calls: [string, unknown][] = [
      ['stop-screen-share', { participantId: c.p.id }],
      ['remove-participant', { participantId: c.p.id }],
      ['unblock-participant', { participantId: c.p.id }],
      ['set-features', { chat: false }],
      ['mute-all', { selfUnmute: false }],
      ['lower-all-hands', {}],
    ];
    for (const [method, p] of calls) await rejectsWith(handleRequest(b.client, method, p), 21002);
  });

  it('a co-host can use them, but cannot stop the host share', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    m.setRole(a.p, b.p.id, 'cohost');
    await publish(m, a.p, true);
    await handleRequest(b.client, 'set-features', { reactions: false });
    assert.equal(m.features.reactions, false);
    await rejectsWith(handleRequest(b.client, 'stop-screen-share', { participantId: a.p.id }), 21302);
  });

  it('set-features refuses an empty or unknown change', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    await rejectsWith(handleRequest(a.client, 'set-features', {}), 90102);
    await rejectsWith(handleRequest(a.client, 'set-features', { recording: true }), 90102);
    await rejectsWith(handleRequest(a.client, 'mute-all', { selfUnmute: 'no' }), 90102);
  });
});

describe('host controls 2: stopping a share', () => {
  it('moderates the screen, tells only the sharer, and nobody receives it any more', async () => {
    const { m, moderates, calls } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await publish(m, b.p, true);
    m.setMediaState(b.p, { screenSharing: true });
    // Ana receives Ben's screen.
    const feed = b.p.media!.feedId;
    const subscriber = fakeHandle(calls);
    a.p.media!.subscriber = subscriber;
    a.p.sub.current = new Set([`${feed}:0`, `${feed}:2`, `${feed}:3`]);

    await m.stopScreenShare(a.p, b.p.id);
    assert.deepEqual(
      moderates().map((c) => [c.mid, c.mute]),
      [
        ['2', true],
        ['3', true],
      ],
    );
    assert.equal(b.p.screenSharing, false);
    assert.deepEqual(events(b.client, 'screen-share-stopped-by-host'), [{ byId: a.p.id, reason: 'host' }]);
    assert.equal(events(a.client, 'screen-share-stopped-by-host').length, 0);
    await tick();
    const update = calls.find((c) => c.request === 'update');
    assert.deepEqual(update?.unsubscribe, [
      { feed, mid: '2' },
      { feed, mid: '3' },
    ]);
  });

  it('a later share by the same person lifts the moderation of the reused mid', async () => {
    const { m, moderates } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await publish(m, b.p, true);
    await m.stopScreenShare(a.p, b.p.id);
    await publish(m, b.p, false); // the SDK stops its share
    await publish(m, b.p, true); // and shares again, on the same m-line
    assert.deepEqual(
      moderates().map((c) => [c.mid, c.mute]),
      [
        ['2', true],
        ['3', true],
        ['2', false],
        ['3', false],
      ],
    );
    assert.equal(b.p.moderated.screen, false);
  });

  it('is a no-op when they are not sharing', async () => {
    const { m, moderates } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await publish(m, b.p);
    await m.stopScreenShare(a.p, b.p.id);
    assert.equal(moderates().length, 0);
    assert.equal(events(b.client, 'screen-share-stopped-by-host').length, 0);
  });
});

describe('host controls 2: removing and blocking', () => {
  it('blocks a signed-in user by default, on every way back in', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben', member('u-ben'));
    const result = await handleRequest(a.client, 'remove-participant', { participantId: b.p.id });
    assert.deepEqual(result, { blocked: true });
    assert.deepEqual(events(b.client, 'removed'), [{ byId: a.p.id, blocked: true }]);
    await rejectsWith(m.join(fakeClient(), params('Ben'), member('u-ben')), 20007);
    // The waiting room doesn't help either.
    m.setWaitingRoom(true);
    await rejectsWith(m.join(fakeClient(), params('Ben'), { ...member('u-ben'), bypassLobby: false }), 20007);
  });

  it('removes every other seat of the same user: another device, a kept seat, the waiting room', async () => {
    const { m, internals } = setup();
    const a = await join(m, 'Ana', HOST);
    const phone = await join(m, 'Ben', member('u-ben'));
    const laptop = await join(m, 'Ben', member('u-ben'));
    assert.notEqual(phone.p.id, laptop.p.id);
    await m.removeByHost(a.p, laptop.p.id);
    assert.ok(!internals.participants.has(phone.p.id), 'the other device is out too');
    assert.deepEqual(events(phone.client, 'removed'), [{ byId: a.p.id, blocked: true }]);

    // A seat kept after a drop (first device), while the second device is in.
    const c1 = await join(m, 'Cy', member('u-cy'));
    const c2 = await join(m, 'Cy', member('u-cy'));
    c1.p.media = null; // nothing to keep: a resumable seat
    m.onClientClosed(c1.p, 1006);
    assert.equal(internals.resumable.size, 1);
    await m.removeByHost(a.p, c2.p.id);
    assert.equal(internals.resumable.size, 0);

    // A waiting-room entry, while another device is in.
    const d = await join(m, 'Dan', member('u-dan'));
    m.setWaitingRoom(true);
    const waitingClient = fakeClient();
    assert.equal((await m.join(waitingClient, params('Dan'), { ...member('u-dan'), bypassLobby: false })).status, 'waiting');
    await m.removeByHost(a.p, d.p.id);
    assert.ok(waitingClient.sent.some((s) => s.event === 'denied'));
    assert.deepEqual((events(a.client, 'waiting-room-updated').at(-1) as { waiting: unknown[] }).waiting, []);
  });

  it('a guest is not blocked and can come back; block: false does not block', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const g = await join(m, 'Gus');
    assert.deepEqual(await m.removeByHost(a.p, g.p.id), { blocked: false });
    await join(m, 'Gus');
    const b = await join(m, 'Ben', member('u-ben'));
    assert.deepEqual(await m.removeByHost(a.p, b.p.id, false), { blocked: false });
    await join(m, 'Ben', member('u-ben'));
  });

  it('never blocks the organizer', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben', member('u-ben'));
    m.setRole(a.p, b.p.id, 'host'); // Ana is co-host now, Ben host
    const c = await join(m, 'Cy', member('u-cy'));
    m.setRole(b.p, c.p.id, 'cohost');
    assert.deepEqual(await m.removeByHost(b.p, a.p.id), { blocked: false });
    await join(m, 'Ana', HOST);
  });

  it('unblock lets them back; the list goes to hosts and co-hosts only', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const c = await join(m, 'Cy');
    const b = await join(m, 'Ben', member('u-ben'));
    await m.removeByHost(a.p, b.p.id);
    const list = events(a.client, 'blocked-updated').at(-1) as { blocked: { id: string; displayName: string; byId: string }[] };
    assert.deepEqual(
      list.blocked.map((x) => [x.id, x.displayName, x.byId]),
      [[b.p.id, 'Ben', a.p.id]],
    );
    assert.equal(events(c.client, 'blocked-updated').length, 0);
    const late = await join(m, 'Dee');
    assert.equal(late.result.blocked, undefined, 'participants do not get the list');
    const host2 = await join(m, 'Eve', member('u-eve', 'cohost'));
    assert.equal(host2.result.blocked?.length, 1);

    m.unblock(a.p, b.p.id);
    assert.deepEqual((events(a.client, 'blocked-updated').at(-1) as { blocked: unknown[] }).blocked, []);
    const back = await join(m, 'Ben', member('u-ben'));
    assert.equal(back.p.id, b.p.id, 'same participant id as before');
    m.unblock(a.p, b.p.id); // not blocked: nothing happens
  });

  it('the list keeps the newest entries past its cap', () => {
    const list = new Blocklist();
    for (let i = 0; i <= MAX_BLOCKED; i++) list.add(new Participant(`P${i}`, member(`u-${i}`)), 'host');
    assert.equal(list.list().length, MAX_BLOCKED);
    assert.equal(list.has('u-0'), false);
    assert.equal(list.has(`u-${MAX_BLOCKED}`), true);
  });
});

describe('host controls 2: features', () => {
  it('merges per field and broadcasts only real changes', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await m.setFeatures(a.p, { chat: false });
    await m.setFeatures(a.p, { reactions: false });
    await m.setFeatures(a.p, { chat: false }); // no change
    const updates = events(b.client, 'meeting-updated') as { features: Record<string, unknown> }[];
    assert.equal(updates.length, 2);
    assert.deepEqual(updates.at(-1)?.features, { chat: false, reactions: false, screenShare: 'everyone', selfUnmute: true });
  });

  it('chat and reactions off refuse participants but not hosts', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await m.setFeatures(a.p, { chat: false, reactions: false });
    await rejectsWith(() => m.sendChat(b.p, 'hi', null), 21101);
    await rejectsWith(() => m.sendReaction(b.p, '👍'), 21102);
    m.sendChat(a.p, 'announcement', null);
    m.sendReaction(a.p, '👍');
  });

  it('hosts-only sharing stops running participant shares, not a co-host share', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    m.setRole(a.p, c.p.id, 'cohost');
    await publish(m, b.p, true);
    await publish(m, c.p, true);
    await m.setFeatures(a.p, { screenShare: 'hosts' });
    assert.deepEqual(events(b.client, 'screen-share-stopped-by-host'), [{ byId: a.p.id, reason: 'hosts-only' }]);
    assert.equal(events(c.client, 'screen-share-stopped-by-host').length, 0);
    await rejectsWith(() => m.setMediaState(b.p, { screenSharing: true }), 21301);
  });

  it('a late joiner gets the live features, not the saved ones', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    await m.setFeatures(a.p, { chat: false });
    const late = await join(m, 'Dee');
    assert.equal(late.result.meeting.features.chat, false);
  });
});

describe('host controls 2: hard mute', () => {
  it('mute-all with selfUnmute false sets the flag before any media server call', async () => {
    const { m, calls } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben', ANONYMOUS, false);
    await publish(m, b.p);
    let flagAtFirstModerate: boolean | undefined;
    const before = calls.length;
    const push = calls.push.bind(calls);
    calls.push = (...items: MediaCall[]) => {
      if (flagAtFirstModerate === undefined && items.some((c) => c.request === 'moderate')) flagAtFirstModerate = m.features.selfUnmute;
      return push(...items);
    };
    await handleRequest(a.client, 'mute-all', { selfUnmute: false });
    assert.ok(calls.length > before);
    assert.equal(flagAtFirstModerate, false);
  });

  it('refuses a participant unmute (21103) and keeps the stream moderated; a co-host can unmute', async () => {
    const { m, moderates } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    m.setRole(a.p, c.p.id, 'cohost');
    await publish(m, b.p);
    await publish(m, c.p);
    await m.muteAll(a.p, false);
    await rejectsWith(m.setMediaState(b.p, { micMuted: false }), 21103);
    assert.equal(b.p.moderated.audio, true);
    assert.equal(b.p.micMuted, true);
    assert.ok(!moderates().some((x) => x.id === b.p.media!.feedId && x.mute === false));
    await m.setMediaState(c.p, { micMuted: false });
    assert.equal(c.p.micMuted, false);
  });

  it('ask to unmute lets one person speak; muting them again takes it back', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await publish(m, b.p);
    await m.muteAll(a.p, false);
    m.requestUnmute(a.p, b.p.id);
    assert.equal(b.p.unmuteAllowed, true);
    assert.equal((events(a.client, 'participant-updated').at(-1) as { unmuteAllowed?: boolean }).unmuteAllowed, true);
    await m.setMediaState(b.p, { micMuted: false });
    assert.equal(b.p.moderated.audio, false);
    await m.muteParticipant(a.p, b.p.id);
    assert.equal(b.p.unmuteAllowed, false);
    await rejectsWith(m.setMediaState(b.p, { micMuted: false }), 21103);
  });

  it('turning self-unmute back on lets people unmute', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await publish(m, b.p);
    await m.muteAll(a.p, false);
    await m.setFeatures(a.p, { selfUnmute: true });
    await m.setMediaState(b.p, { micMuted: false });
    assert.equal(b.p.micMuted, false);
  });

  it('a joiner under hard mute is muted and moderated after publishing, whatever they asked', async () => {
    const { m, moderates } = setup();
    const a = await join(m, 'Ana', HOST);
    await m.muteAll(a.p, false);
    const b = await join(m, 'Ben', ANONYMOUS, false);
    assert.equal(b.result.self.micMuted, true);
    await publish(m, b.p);
    assert.equal(b.p.moderated.audio, true);
    assert.ok(moderates().some((x) => x.id === b.p.media!.feedId && x.mute === true));
  });

  it('someone who loses co-host under hard mute is muted', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    m.setRole(a.p, b.p.id, 'cohost');
    await publish(m, b.p);
    await m.muteAll(a.p, false);
    await m.setMediaState(b.p, { micMuted: false });
    m.setRole(a.p, b.p.id, 'participant');
    assert.equal(b.p.micMuted, true);
    assert.equal(b.p.moderated.audio, true);
    assert.ok(b.client.sent.some((s) => s.event === 'muted-by-host'));
  });

  it('an unmute in flight plus a hard mute-all ends muted, here and at the media server', async () => {
    const { m, moderates } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await publish(m, b.p);
    await m.muteParticipant(a.p, b.p.id); // soft: moderated, may unmute
    const unmute = m.setMediaState(b.p, { micMuted: false }); // still waiting on the media server
    const muteAll = m.muteAll(a.p, false);
    await Promise.all([unmute, muteAll]);
    assert.equal(b.p.moderated.audio, true);
    assert.equal(b.p.micMuted, true);
    const last = moderates()
      .filter((x) => x.id === b.p.media!.feedId)
      .at(-1);
    assert.equal(last?.mute, true, 'the media server ends muted');
  });
});

describe('host controls 2: fan-out', () => {
  it('mute-all at 50 people sends one participants-changed per person, no per-person updates', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const others = [];
    for (let i = 0; i < 49; i++) others.push(await join(m, `P${i}`, ANONYMOUS, false));
    for (const o of others) await publish(m, o.p);
    for (const c of [a, ...others]) c.client.sent.length = 0;
    await m.muteAll(a.p);
    for (const c of [a, ...others]) {
      assert.equal(events(c.client, 'participants-changed').length, 1);
      assert.equal(events(c.client, 'participant-updated').length, 0);
    }
    const change = events(a.client, 'participants-changed')[0] as { participantIds: string[]; changes: unknown };
    assert.equal(change.participantIds.length, 49);
    assert.deepEqual(change.changes, { micMuted: true, unmuteAllowed: false });
  });

  it('lower-all-hands sends one event, and none when no hand is up', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    m.lowerAllHands(a.p);
    assert.equal(events(a.client, 'participants-changed').length, 0);
    m.setHand(b.p, true);
    m.setHand(c.p, true);
    m.lowerAllHands(a.p);
    assert.deepEqual(events(a.client, 'participants-changed'), [{ participantIds: [b.p.id, c.p.id], changes: { handRaised: false }, byId: a.p.id }]);
    assert.equal(b.p.handRaised || c.p.handRaised, false);
  });
});
