import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DMeet } from '../src/dmeet.js';
import { DMeetError } from '../src/errors.js';
import type { BlockedParticipant, JoinedResult, MeetingFeatures, MeetingInfo, ParticipantInfo } from '../src/protocol.js';

// ---------------------------------------------------------------- a fake DMeet server, fake devices and fake WebRTC

type Sent = { id: number; method: string; params: Record<string, unknown> };
/** Answers to requests the test wants to fail: method → protocol error. */
let failing: Record<string, { code: string; message: string; errorId?: number; ref?: string }> = {};
/** Results for requests (default {}). */
let results: Record<string, unknown> = {};
let sockets: FakeSocket[] = [];
let joinResult: () => JoinedResult;
/** What happened, in order: requests sent and changes to the mic track. */
let timeline: string[] = [];

class FakeSocket {
  readyState = 0;
  sent: Sent[] = [];
  onopen?: () => void;
  onmessage?: (ev: { data: string }) => void;
  onerror?: () => void;
  onclose?: (ev: { code: number; reason: string }) => void;
  constructor() {
    sockets.push(this);
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.();
    });
  }
  send(text: string) {
    const msg = JSON.parse(text) as Sent;
    this.sent.push(msg);
    timeline.push(`request ${msg.method} ${JSON.stringify(msg.params)}`);
    const error = failing[msg.method];
    const result = msg.method === 'join' ? joinResult() : msg.method === 'publish' ? { sdp: 'answer' } : (results[msg.method] ?? {});
    setTimeout(() => this.receive(error ? { type: 'response', id: msg.id, ok: false, error } : { type: 'response', id: msg.id, ok: true, result }));
  }
  receive(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  event(event: string, data: unknown) {
    this.receive({ type: 'event', event, data });
  }
  close(code = 1000, reason = '') {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

class FakeTrack {
  private on = true;
  stopped = false;
  constructor(readonly kind: 'audio' | 'video') {}
  get enabled() {
    return this.on;
  }
  set enabled(v: boolean) {
    if (this.kind === 'audio') timeline.push(`mic ${v ? 'on' : 'off'}`);
    this.on = v;
  }
  stop() {
    this.stopped = true;
  }
  addEventListener() {}
}

let nextMid = 0;
class FakePeerConnection {
  connectionState = 'new';
  signalingState = 'stable';
  localDescription: { type: string; sdp: string } | null = null;
  onicecandidate: unknown = null;
  onconnectionstatechange: unknown = null;
  addTransceiver() {
    return { mid: String(nextMid++), direction: 'sendonly', sender: { replaceTrack: async () => undefined }, stop() {} };
  }
  async createOffer() {
    return { type: 'offer', sdp: 'offer' };
  }
  async createAnswer() {
    return { type: 'answer', sdp: 'answer' };
  }
  async setLocalDescription(d: { type: string; sdp: string }) {
    this.localDescription = d;
  }
  async setRemoteDescription() {}
  getTransceivers() {
    return [];
  }
  async getStats() {
    return new Map();
  }
  close() {}
}

let screenTrack: FakeTrack;
const mediaDevices = {
  getUserMedia: async () => ({ getAudioTracks: () => [new FakeTrack('audio')], getVideoTracks: () => [] }),
  getDisplayMedia: async () => {
    screenTrack = new FakeTrack('video');
    return { getVideoTracks: () => [screenTrack], getAudioTracks: () => [] };
  },
};

const person = (id: string, role: ParticipantInfo['role'] = 'participant', extra: Partial<ParticipantInfo> = {}): ParticipantInfo => ({
  id,
  displayName: id,
  role,
  joinedAt: 0,
  micMuted: true,
  cameraOff: true,
  screenSharing: false,
  handRaised: false,
  reconnecting: false,
  streams: [],
  ...extra,
});
const info = (features?: MeetingFeatures): MeetingInfo => ({
  id: 'room',
  title: 'Room',
  locked: false,
  waitingRoomEnabled: false,
  startedAt: 0,
  spotlight: [],
  ...(features ? { features } : {}),
});
const OPEN: MeetingFeatures = { chat: true, reactions: true, screenShare: 'everyone', selfUnmute: true };
const LOCKED: MeetingFeatures = { ...OPEN, selfUnmute: false };

/** Joins as `me` (mic captured, muted) with Ben and Cy. The server state comes from `server` and can change between joins. */
async function joined(role: ParticipantInfo['role'] = 'participant', features: MeetingFeatures | undefined = OPEN, extra: Partial<JoinedResult> = {}) {
  failing = {};
  results = {};
  sockets = [];
  timeline = [];
  const server = { features, self: person('me', role) };
  joinResult = () => ({
    status: 'joined',
    self: server.self,
    meeting: info(server.features),
    participants: [person('ben'), person('cy')],
    messages: [],
    waiting: [],
    resumeToken: 'resume',
    iceServers: [],
    mediaKept: true,
    ...extra,
  });
  const dmeet = new DMeet({
    serverUrl: 'ws://test',
    logLevel: 'silent',
    telemetry: false,
    webrtc: {
      WebSocket: FakeSocket as unknown as typeof WebSocket,
      RTCPeerConnection: FakePeerConnection as unknown as typeof RTCPeerConnection,
      MediaStream: class {} as unknown as typeof MediaStream,
      mediaDevices: mediaDevices as unknown as MediaDevices,
    },
  });
  const meeting = dmeet.meeting('room');
  await meeting.join({ displayName: 'Me', video: false, micMuted: true });
  timeline = [];
  return { meeting, server, socket: () => sockets.at(-1)! };
}

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const requests = (s: FakeSocket, method: string) => s.sent.filter((m) => m.method === method).map((m) => m.params);
const rejectsWith = (p: Promise<unknown>, code: string, errorId?: number) =>
  assert.rejects(p, (err: unknown) => err instanceof DMeetError && err.code === code && (errorId === undefined || err.errorId === errorId));

// ---------------------------------------------------------------- tests

describe('hard mute in the SDK', () => {
  it('asks the server before turning the mic on, and changes nothing on a refusal', async () => {
    const { meeting, socket } = await joined('participant', LOCKED);
    assert.equal(meeting.canUnmute, false);
    failing = { 'set-media-state': { code: 'forbidden', message: 'A host turned off unmuting in this meeting.', errorId: 21103, ref: 'R-12345678' } };
    await rejectsWith(meeting.setMicEnabled(true), 'forbidden', 21103);
    assert.deepEqual(timeline, ['request set-media-state {"micMuted":false}'], 'no audio before the answer');
    assert.equal(meeting.isMicEnabled, false);
    assert.equal(meeting.local!.micMuted, true);
    assert.equal(requests(socket(), 'set-media-state').length, 1);
    await meeting.leave();
  });

  it('turns the mic on after the server agrees (a host asked this person to unmute)', async () => {
    const { meeting } = await joined('participant', LOCKED);
    await meeting.setMicEnabled(true);
    assert.deepEqual(timeline, ['request set-media-state {"micMuted":false}', 'mic on']);
    assert.equal(meeting.isMicEnabled, true);
    await meeting.leave();
  });

  it('keeps the track first when unmuting is allowed, so it stays instant', async () => {
    const { meeting } = await joined('participant', OPEN);
    await meeting.setMicEnabled(true);
    assert.deepEqual(timeline, ['mic on', 'request set-media-state {"micMuted":false}']);
    await meeting.leave();
  });

  it('arrives muted under hard mute, whatever was chosen before joining', async () => {
    failing = {};
    sockets = [];
    joinResult = () => ({
      status: 'joined',
      self: person('me'),
      meeting: info(LOCKED),
      participants: [],
      messages: [],
      waiting: [],
      resumeToken: 'resume',
      iceServers: [],
      mediaKept: false,
    });
    const dmeet = new DMeet({
      serverUrl: 'ws://test',
      logLevel: 'silent',
      telemetry: false,
      webrtc: {
        WebSocket: FakeSocket as unknown as typeof WebSocket,
        RTCPeerConnection: FakePeerConnection as unknown as typeof RTCPeerConnection,
        MediaStream: class {} as unknown as typeof MediaStream,
        mediaDevices: mediaDevices as unknown as MediaDevices,
      },
    });
    const meeting = dmeet.meeting('room');
    await meeting.join({ displayName: 'Me', video: false, micMuted: false });
    assert.equal(meeting.isMicEnabled, false);
    assert.equal(meeting.local!.micMuted, true);
    await meeting.leave();
  });

  it('reads canUnmute, canChat and canReact from the features and the role', async () => {
    const { meeting, socket } = await joined('participant', OPEN);
    assert.deepEqual([meeting.canUnmute, meeting.canChat, meeting.canReact], [true, true, true]);
    socket().event('meeting-updated', info({ chat: false, reactions: false, screenShare: 'hosts', selfUnmute: false }));
    assert.deepEqual([meeting.canUnmute, meeting.canChat, meeting.canReact, meeting.canShareScreen], [false, false, false, false]);
    socket().event('participant-updated', person('me', 'participant', { unmuteAllowed: true }));
    assert.equal(meeting.local!.unmuteAllowed, true);
    assert.equal(meeting.canUnmute, true);
    socket().event('participant-updated', person('me', 'cohost'));
    assert.deepEqual([meeting.canUnmute, meeting.canChat, meeting.canReact, meeting.canShareScreen], [true, true, true, true]);
    await meeting.leave();
  });

  it('treats an older server (no features) as everything allowed', async () => {
    const { meeting } = await joined('participant', undefined);
    assert.deepEqual(meeting.features, { chat: true, reactions: true, screenShare: 'everyone', selfUnmute: true });
    assert.equal(meeting.canUnmute, true);
    await meeting.leave();
  });
});

describe('bulk changes', () => {
  it('applies participants-changed and emits participantUpdated per person', async () => {
    const { meeting, socket } = await joined('host');
    socket().event('participants-changed', { participantIds: ['ben', 'cy'], changes: { handRaised: true }, byId: 'me' });
    const updated: string[] = [];
    meeting.on('participantUpdated', (p) => updated.push(p.id));
    socket().event('participants-changed', { participantIds: ['ben', 'cy', 'gone'], changes: { handRaised: false }, byId: 'me' });
    assert.deepEqual(updated, ['ben', 'cy']);
    assert.ok(meeting.participants.every((p) => !p.handRaised));
    await meeting.leave();
  });

  it('mutes the local track when you are included', async () => {
    const { meeting, socket } = await joined('participant', OPEN);
    await meeting.setMicEnabled(true);
    assert.equal(meeting.isMicEnabled, true);
    socket().event('participants-changed', { participantIds: ['me', 'ben'], changes: { micMuted: true, unmuteAllowed: false }, byId: 'ben' });
    assert.equal(meeting.isMicEnabled, false);
    assert.equal(meeting.local!.micMuted, true);
    await meeting.leave();
  });
});

describe('host stops your screen share', () => {
  it('stops the local screen tracks, tells the server, then fires the event', async () => {
    const { meeting, socket } = await joined('participant');
    await meeting.startScreenShare();
    const seen: { by: string | null; reason: string }[] = [];
    meeting.on('screenShareStoppedByHost', (e) => seen.push({ by: e.by?.id ?? null, reason: e.reason }));
    socket().event('screen-share-stopped-by-host', { byId: 'ben', reason: 'host' });
    for (let i = 0; i < 20 && !seen.length; i++) await tick(5);
    assert.equal(screenTrack.stopped, true);
    assert.equal(meeting.isScreenSharing, false);
    assert.deepEqual(requests(socket(), 'set-media-state').at(-1), { screenSharing: false });
    assert.deepEqual(seen, [{ by: 'ben', reason: 'host' }]);
    await meeting.leave();
  });
});

describe('features', () => {
  it('fires featuresChanged on meeting-updated, only when they change', async () => {
    const { meeting, socket } = await joined('participant');
    const seen: { chat: boolean; was: boolean }[] = [];
    meeting.on('featuresChanged', (e) => seen.push({ chat: e.features.chat, was: e.previous.chat }));
    socket().event('meeting-updated', info({ ...OPEN, chat: false }));
    socket().event('meeting-updated', { ...info({ ...OPEN, chat: false }), locked: true });
    assert.deepEqual(seen, [{ chat: false, was: true }]);
    await meeting.leave();
  });

  it('fires featuresChanged after a reconnect whose snapshot differs', async () => {
    const { meeting, server, socket } = await joined('participant');
    const seen: boolean[] = [];
    meeting.on('featuresChanged', (e) => seen.push(e.features.selfUnmute));
    server.features = LOCKED; // changed while we were away
    socket().close(1006, 'network change');
    for (let i = 0; i < 40 && !seen.length; i++) await tick(50);
    assert.equal(meeting.state, 'joined');
    assert.deepEqual(seen, [false]);
    await meeting.leave();
  });

  it('setFeatures sends only the given fields, and checks them first', async () => {
    const { meeting, socket } = await joined('host');
    await meeting.setFeatures({ chat: false });
    assert.deepEqual(requests(socket(), 'set-features'), [{ chat: false }]);
    await rejectsWith(meeting.setFeatures({}), 'invalid-request', 90102);
    await rejectsWith(meeting.setFeatures({ screenShare: 'nobody' as 'hosts' }), 'invalid-request', 90102);
    assert.equal(requests(socket(), 'set-features').length, 1);
    await meeting.leave();
  });

  it('refuses chat and reactions locally when they are off for you', async () => {
    const { meeting, socket } = await joined('participant', { ...OPEN, chat: false, reactions: false });
    await rejectsWith(meeting.sendMessage('hi'), 'forbidden', 21101);
    await rejectsWith(meeting.sendReaction('👍'), 'forbidden', 21102);
    assert.equal(requests(socket(), 'send-chat').length, 0);
    await meeting.leave();
  });
});

describe('removing and blocking', () => {
  it('removed with blocked ends with error 20007', async () => {
    const { meeting, socket } = await joined('participant');
    const ended = new Promise<{ reason: string; errorId?: number }>((resolve) => meeting.on('ended', (e) => resolve({ reason: e.reason, errorId: e.error?.errorId })));
    socket().event('removed', { byId: 'ben', blocked: true });
    assert.deepEqual(await ended, { reason: 'removed', errorId: 20007 });
  });

  it('removed without blocked ends with no error', async () => {
    const { meeting, socket } = await joined('participant');
    const ended = new Promise<{ reason: string; error?: unknown }>((resolve) => meeting.on('ended', (e) => resolve(e)));
    socket().event('removed', { byId: 'ben' });
    assert.deepEqual(await ended, { reason: 'removed', error: undefined });
  });

  it('removeParticipant resolves with blocked, false from an older server', async () => {
    const { meeting, socket } = await joined('host');
    results = { 'remove-participant': { blocked: true } };
    assert.deepEqual(await meeting.removeParticipant('ben'), { blocked: true });
    results = {};
    assert.deepEqual(await meeting.removeParticipant('cy', { block: false }), { blocked: false });
    assert.deepEqual(requests(socket(), 'remove-participant'), [{ participantId: 'ben' }, { participantId: 'cy', block: false }]);
    await meeting.leave();
  });

  it('keeps the blocked list for hosts', async () => {
    const blocked: BlockedParticipant[] = [{ id: 'eve', displayName: 'Eve', blockedAt: 1, byId: 'me' }];
    const { meeting, socket } = await joined('host', OPEN, { blocked });
    assert.deepEqual(meeting.blockedParticipants, blocked);
    const seen: BlockedParticipant[][] = [];
    meeting.on('blockedParticipantsUpdated', (list) => seen.push(list));
    socket().event('blocked-updated', { blocked: [] });
    assert.deepEqual(seen, [[]]);
    await meeting.unblockParticipant('eve');
    assert.deepEqual(requests(socket(), 'unblock-participant'), [{ participantId: 'eve' }]);
    await meeting.leave();
  });

  it('every new host method fails fast for participants', async () => {
    const { meeting, socket } = await joined('participant');
    await rejectsWith(meeting.stopParticipantScreenShare('ben'), 'forbidden', 21002);
    await rejectsWith(meeting.lowerAllHands(), 'forbidden', 21002);
    await rejectsWith(meeting.setFeatures({ chat: false }), 'forbidden', 21002);
    await rejectsWith(meeting.unblockParticipant('ben'), 'forbidden', 21002);
    await rejectsWith(meeting.muteAll({ allowSelfUnmute: false }), 'forbidden', 21002);
    assert.equal(socket().sent.filter((m) => m.method !== 'join' && m.method !== 'publish' && m.method !== 'trickle').length, 0);
    await meeting.leave();
  });

  it('muteAll sends selfUnmute only when given', async () => {
    const { meeting, socket } = await joined('host');
    await meeting.muteAll();
    await meeting.muteAll({ allowSelfUnmute: false });
    await meeting.lowerAllHands();
    await meeting.stopParticipantScreenShare('ben');
    assert.deepEqual(requests(socket(), 'mute-all'), [{}, { selfUnmute: false }]);
    assert.equal(requests(socket(), 'lower-all-hands').length, 1);
    assert.deepEqual(requests(socket(), 'stop-screen-share'), [{ participantId: 'ben' }]);
    await meeting.leave();
  });
});

describe('host controls 3: ask to turn on camera, turn off chat for one person', () => {
  it('sends request-video and set-chat-blocked, and they fail fast for participants', async () => {
    const host = await joined('host');
    await host.meeting.requestVideo('ben');
    await host.meeting.setParticipantChatBlocked('cy', true);
    assert.deepEqual(requests(host.socket(), 'request-video'), [{ participantId: 'ben' }]);
    assert.deepEqual(requests(host.socket(), 'set-chat-blocked'), [{ participantId: 'cy', blocked: true }]);
    await host.meeting.leave();
    const { meeting, socket } = await joined('participant');
    await rejectsWith(meeting.requestVideo('ben'), 'forbidden', 21002);
    await rejectsWith(meeting.setParticipantChatBlocked('ben', true), 'forbidden', 21002);
    assert.equal(requests(socket(), 'request-video').length + requests(socket(), 'set-chat-blocked').length, 0);
    await meeting.leave();
  });

  it('video-requested fires videoRequested and never touches the camera', async () => {
    const { meeting, socket } = await joined('participant');
    const seen: (string | undefined)[] = [];
    meeting.on('videoRequested', ({ by }) => seen.push(by?.id));
    socket().event('video-requested', { byId: 'ben' });
    await tick(20);
    assert.deepEqual(seen, ['ben']);
    assert.equal(meeting.isCameraEnabled, false);
    assert.equal(requests(socket(), 'set-media-state').length, 0);
    await meeting.leave();
  });

  it('chat-block-changed updates canChat before chatBlockChanged fires, and sendMessage says why', async () => {
    const { meeting, socket } = await joined('participant');
    const seen: { blocked: boolean; by?: string; canChat: boolean }[] = [];
    meeting.on('chatBlockChanged', ({ blocked, by }) => seen.push({ blocked, by: by?.id, canChat: meeting.canChat }));
    socket().event('chat-block-changed', { byId: 'ben', blocked: true });
    assert.deepEqual(seen, [{ blocked: true, by: 'ben', canChat: false }]);
    assert.equal(meeting.local?.chatBlocked, true);
    await rejectsWith(meeting.sendMessage('hi'), 'forbidden', 21104);
    await rejectsWith(meeting.sendMessage('psst', { toId: 'ben' }), 'forbidden', 21104);
    socket().event('chat-block-changed', { byId: 'ben', blocked: false });
    socket().event('meeting-updated', info({ ...OPEN, chat: false }));
    await rejectsWith(meeting.sendMessage('hi'), 'forbidden', 21101);
    assert.equal(requests(socket(), 'send-chat').length, 0);
    await meeting.leave();
  });

  it('reads chatBlocked on others from participant-updated', async () => {
    const { meeting, socket } = await joined('host');
    socket().event('participant-updated', person('ben', 'participant', { chatBlocked: true }));
    assert.equal(meeting.getParticipant('ben')?.chatBlocked, true);
    socket().event('participant-updated', person('ben'));
    assert.equal(meeting.getParticipant('ben')?.chatBlocked, false);
    await meeting.leave();
  });

  it('supports() follows the capabilities of the server joined', async () => {
    const older = await joined('host');
    assert.equal(older.meeting.supports('request-video'), false);
    await older.meeting.leave();
    const { meeting } = await joined('host', OPEN, { capabilities: ['request-video', 'chat-block'] });
    assert.equal(meeting.supports('request-video'), true);
    assert.equal(meeting.supports('chat-block'), true);
    await meeting.leave();
  });

  it('fires chatBlockChanged with by null after a reconnect whose snapshot differs', async () => {
    const { meeting, server, socket } = await joined('participant');
    const seen: { blocked: boolean; by: unknown }[] = [];
    meeting.on('chatBlockChanged', ({ blocked, by }) => seen.push({ blocked, by }));
    server.self = person('me', 'participant', { chatBlocked: true }); // blocked while we were away
    socket().close(1006, 'network change');
    for (let i = 0; i < 40 && !seen.length; i++) await tick(50);
    assert.equal(meeting.state, 'joined');
    assert.deepEqual(seen, [{ blocked: true, by: null }]);
    assert.equal(meeting.canChat, false);
    await meeting.leave();
  });
});
