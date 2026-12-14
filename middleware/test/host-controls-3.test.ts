import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Meeting } from '../src/meetings/meeting.js';
import { ANONYMOUS, type Identity } from '../src/meetings/participant.js';
import { handleRequest } from '../src/signaling/handlers.js';
import { HOST, POLICY, events, fakeClient, join, member, params, publish, rejectsWith, setup, tick } from './host-fakes.js';

type Info = { id: string; chatBlocked?: boolean };
const updatesAbout = (client: { sent: { event: string; data: unknown }[] }, id: string) => events(client, 'participant-updated').filter((d) => (d as Info).id === id) as Info[];

/** Rejoin with a resume token (in place with keepMedia, or with new media). */
async function rejoin(m: Meeting, name: string, resumeToken: string, identity: Identity = ANONYMOUS, keepMedia = false) {
  const client = fakeClient();
  const result = await m.join(client, { ...(params(name) as object), resumeToken, keepMedia } as never, identity);
  assert.equal(result.status, 'joined');
  return { client, p: client.participant!, result: result as { self: Info; capabilities?: string[] } };
}

describe('host controls 3: ask to turn on camera', () => {
  it('reaches only the target and changes nothing on the server', async () => {
    const { m, calls } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    const before = calls.length;
    m.requestVideo(a.p, b.p.id);
    assert.deepEqual(events(b.client, 'video-requested'), [{ byId: a.p.id }]);
    assert.equal(events(c.client, 'video-requested').length, 0);
    assert.equal(events(a.client, 'video-requested').length, 0);
    assert.equal(b.p.cameraOff, true);
    assert.equal(calls.length, before, 'nothing goes to the media server');
  });

  it('does nothing for a camera that is on, for yourself, or for someone reconnecting', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    await m.setMediaState(b.p, { cameraOff: false });
    m.requestVideo(a.p, b.p.id);
    m.requestVideo(a.p, a.p.id);
    m.onClientClosed(c.p, 1006, '');
    m.requestVideo(a.p, c.p.id);
    assert.equal(events(b.client, 'video-requested').length, 0);
    assert.equal(events(a.client, 'video-requested').length, 0);
    assert.equal(events(c.client, 'video-requested').length, 0);
  });

  it('a repeat ask within 10 s, from any host, sends nothing; one after it does', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    m.setRole(a.p, c.p.id, 'cohost');
    m.requestVideo(a.p, b.p.id);
    m.requestVideo(a.p, b.p.id);
    m.requestVideo(c.p, b.p.id);
    assert.equal(events(b.client, 'video-requested').length, 1);
    b.p.lastVideoAskAt -= 10_000;
    m.requestVideo(c.p, b.p.id);
    assert.deepEqual(events(b.client, 'video-requested').at(-1), { byId: c.p.id });
    assert.equal(events(b.client, 'video-requested').length, 2);
  });

  it('is for hosts and co-hosts (21002) and only for people in the meeting (21201)', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await rejectsWith(handleRequest(b.client, 'request-video', { participantId: a.p.id }), 21002);
    await rejectsWith(handleRequest(a.client, 'request-video', { participantId: 'nobody' }), 21201);
    await handleRequest(a.client, 'request-video', { participantId: b.p.id });
    assert.equal(events(b.client, 'video-requested').length, 1);
  });
});

describe('host controls 3: ask to unmute cooldown', () => {
  it('under hard mute, a repeat ask still lets them speak but shows no second prompt', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await publish(m, b.p);
    await m.muteAll(a.p, false);
    m.requestUnmute(a.p, b.p.id);
    await m.muteParticipant(a.p, b.p.id);
    assert.equal(b.p.unmuteAllowed, false);
    m.requestUnmute(a.p, b.p.id);
    assert.equal(b.p.unmuteAllowed, true, 'the second ask still grants');
    assert.equal(events(b.client, 'unmute-requested').length, 1, 'but the prompt is not repeated');
    b.p.lastUnmuteAskAt -= 10_000;
    m.requestUnmute(a.p, b.p.id);
    assert.equal(events(b.client, 'unmute-requested').length, 2);
  });
});

describe('host controls 3: turning off chat for one person', () => {
  it('refuses their public and private messages with 21104; they can still read and be written to', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    m.sendChat(c.p, 'before', null);
    m.setChatBlocked(a.p, b.p.id, true);
    assert.deepEqual(events(b.client, 'chat-block-changed'), [{ byId: a.p.id, blocked: true }]);
    assert.equal(events(c.client, 'chat-block-changed').length, 0);
    await rejectsWith(() => m.sendChat(b.p, 'hi', null), 21104);
    await rejectsWith(() => m.sendChat(b.p, 'hi host', a.p.id), 21104);
    m.sendChat(c.p, 'public', null);
    m.sendChat(c.p, 'just for you', b.p.id);
    assert.deepEqual(
      events(b.client, 'chat').map((x) => (x as { text: string }).text),
      ['before', 'public', 'just for you'],
    );
    // Back after a drop, the history they get still has the public messages.
    m.onClientClosed(b.p, 1006, '');
    const back = await rejoin(m, 'Ben', b.p.resumeToken, ANONYMOUS, true);
    const history = (back.result as unknown as { messages: { text: string }[] }).messages.map((x) => x.text);
    assert.deepEqual(history, ['before', 'public', 'just for you']);
  });

  it('goes out once to everyone with chatBlocked, absent again after unblocking; repeats broadcast nothing', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    m.setChatBlocked(a.p, b.p.id, true);
    m.setChatBlocked(a.p, b.p.id, true);
    assert.deepEqual(
      updatesAbout(c.client, b.p.id).map((u) => u.chatBlocked),
      [true],
    );
    m.setChatBlocked(a.p, b.p.id, false);
    m.setChatBlocked(a.p, b.p.id, false);
    const updates = updatesAbout(c.client, b.p.id);
    assert.equal(updates.length, 2);
    assert.equal('chatBlocked' in updates[1]!, false);
    assert.deepEqual(events(b.client, 'chat-block-changed').at(-1), { byId: a.p.id, blocked: false });
    m.sendChat(b.p, 'back', null);
  });

  it('never applies to hosts or co-hosts (21105), including a co-host targeting the host and yourself', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    const c = await join(m, 'Cy');
    m.setRole(a.p, c.p.id, 'cohost');
    await rejectsWith(handleRequest(c.client, 'set-chat-blocked', { participantId: a.p.id, blocked: true }), 21105);
    await rejectsWith(handleRequest(c.client, 'set-chat-blocked', { participantId: c.p.id, blocked: true }), 21105);
    await rejectsWith(handleRequest(a.client, 'set-chat-blocked', { participantId: c.p.id, blocked: true }), 21105);
    await rejectsWith(handleRequest(b.client, 'set-chat-blocked', { participantId: b.p.id, blocked: true }), 21002);
    await rejectsWith(handleRequest(a.client, 'set-chat-blocked', { participantId: 'nobody', blocked: true }), 21201);
    await handleRequest(c.client, 'set-chat-blocked', { participantId: b.p.id, blocked: true });
    assert.equal(b.p.chatBlocked, true);
  });

  it('the block is the reason given before chat being off for everyone', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await m.setFeatures(a.p, { chat: false });
    m.setChatBlocked(a.p, b.p.id, true);
    await rejectsWith(() => m.sendChat(b.p, 'x', null), 21104);
    m.setChatBlocked(a.p, b.p.id, false);
    await rejectsWith(() => m.sendChat(b.p, 'x', null), 21101);
  });

  it('a promotion lifts it for good: demotion and rejoining do not bring it back', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben', member('u-ben'));
    m.setChatBlocked(a.p, b.p.id, true);
    m.setRole(a.p, b.p.id, 'cohost');
    assert.equal(b.p.chatBlocked, false);
    assert.equal('chatBlocked' in (updatesAbout(a.client, b.p.id).at(-1) ?? {}), false);
    m.setRole(a.p, b.p.id, 'participant');
    assert.equal(b.p.chatBlocked, false);
    await m.leave(b.p);
    const again = await join(m, 'Ben', member('u-ben'));
    assert.equal(again.p.chatBlocked, false);
  });

  it('the person promoted to host when the host leaves is no longer blocked', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    m.setChatBlocked(a.p, b.p.id, true);
    await m.leave(a.p);
    assert.equal(b.p.role, 'host');
    assert.equal(b.p.chatBlocked, false);
    m.sendChat(b.p, 'hello', null);
  });
});

describe('host controls 3: chat block across reconnects and rejoins', () => {
  it('stays through a drop, back in place or with new media, and comes back in the join result', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    const token = b.p.resumeToken;
    m.setChatBlocked(a.p, b.p.id, true);
    m.onClientClosed(b.p, 1006, '');
    const inPlace = await rejoin(m, 'Ben', token, ANONYMOUS, true);
    assert.equal(inPlace.result.self.chatBlocked, true);
    m.onClientClosed(inPlace.p, 1006, '');
    const fresh = await rejoin(m, 'Ben', token);
    assert.equal(fresh.result.self.chatBlocked, true);
    await rejectsWith(() => m.sendChat(fresh.p, 'x', null), 21104);
  });

  it('a block while someone is reconnecting is on the held seat, and they learn it on return', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    m.onClientClosed(b.p, 1006, '');
    m.setChatBlocked(a.p, b.p.id, true);
    assert.equal(updatesAbout(a.client, b.p.id).at(-1)?.chatBlocked, true);
    const back = await rejoin(m, 'Ben', b.p.resumeToken, ANONYMOUS, true);
    assert.equal(back.result.self.chatBlocked, true);
  });

  it('a signed-in user stays blocked when they leave and rejoin, and on a second device', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben', member('u-ben'));
    const phone = await join(m, 'Ben (phone)', member('u-ben'));
    m.setChatBlocked(a.p, b.p.id, true);
    assert.equal(phone.p.chatBlocked, true, 'the device already in the meeting too');
    assert.equal(events(phone.client, 'chat-block-changed').length, 1);
    const laptop = await join(m, 'Ben (laptop)', member('u-ben'));
    assert.equal(laptop.p.chatBlocked, true, 'a device that joins later');
    await m.leave(b.p);
    const again = await join(m, 'Ben', member('u-ben'));
    assert.equal(again.p.chatBlocked, true);
    m.setChatBlocked(a.p, again.p.id, false);
    assert.equal(phone.p.chatBlocked, false);
    assert.equal(laptop.p.chatBlocked, false);
  });

  it('a guest who leaves and joins as a new seat is not blocked', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    m.setChatBlocked(a.p, b.p.id, true);
    await m.leave(b.p);
    const again = await join(m, 'Ben');
    assert.equal(again.p.chatBlocked, false);
  });

  it('the join result lists the capabilities', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    assert.deepEqual((a.result as unknown as { capabilities: string[] }).capabilities, ['request-video', 'chat-block']);
  });
});

describe('host controls 3: turning off a camera', () => {
  it('a co-host cannot turn off the host camera (21303); the host can turn off a co-host camera', async () => {
    const { m } = setup(POLICY);
    const a = await join(m, 'Ana', HOST);
    const c = await join(m, 'Cy');
    m.setRole(a.p, c.p.id, 'cohost');
    await rejectsWith(handleRequest(c.client, 'stop-video', { participantId: a.p.id }), 21303);
    await m.stopVideo(a.p, c.p.id);
    assert.deepEqual(events(c.client, 'video-stopped-by-host'), [{ byId: a.p.id }]);
  });

  it('sets the flags before the media server answers, so a camera turned back on meanwhile stays on', async () => {
    const { m } = setup();
    const a = await join(m, 'Ana', HOST);
    const b = await join(m, 'Ben');
    await m.publish(b.p, 'v=0', [{ mid: '1', kind: 'video', source: 'camera' }]);
    await m.setMediaState(b.p, { cameraOff: false });
    const stopping = m.stopVideo(a.p, b.p.id);
    assert.equal(b.p.cameraOff, true);
    assert.equal(b.p.moderated.video, true);
    await m.setMediaState(b.p, { cameraOff: false });
    await stopping;
    await tick();
    assert.equal(b.p.cameraOff, false);
    assert.equal(b.p.moderated.video, false);
  });
});
