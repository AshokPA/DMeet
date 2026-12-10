import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DMeet } from '../src/dmeet.js';
import { DMeetError } from '../src/errors.js';
import type { JoinedResult, MeetingInfo, ParticipantInfo, VideoQuality } from '../src/protocol.js';

// ---------------------------------------------------------------- a fake DMeet server and fake WebRTC

type Sent = { id: number; method: string; params: Record<string, unknown> };
/** Answers to requests the test wants to fail: method → protocol error. */
let failing: Record<string, { code: string; message: string }> = {};
let sockets: FakeSocket[] = [];
let joinResult: () => JoinedResult;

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
    const error = failing[msg.method];
    const result = msg.method === 'join' ? joinResult() : msg.method === 'publish' ? { sdp: 'answer' } : {};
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

class FakePeerConnection {
  connectionState = 'new';
  localDescription: { type: string; sdp: string } | null = null;
  onicecandidate: unknown = null;
  onconnectionstatechange: unknown = null;
  addTransceiver() {
    return { mid: '0', sender: { replaceTrack: async () => undefined }, stop() {} };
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

const person = (id: string, role: ParticipantInfo['role'] = 'participant'): ParticipantInfo => ({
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
});
const info = (spotlight?: string[]): MeetingInfo => ({ id: 'room', title: 'Room', locked: false, waitingRoomEnabled: false, startedAt: 0, ...(spotlight ? { spotlight } : {}) });

/** Joins as `me` with Ben and Cy in the meeting. The server state comes from `server` and can change between joins. */
async function joined(role: ParticipantInfo['role'] = 'host', spotlight: string[] | undefined = []) {
  failing = {};
  sockets = [];
  const server = { spotlight };
  joinResult = () => ({
    status: 'joined',
    self: person('me', role),
    meeting: info(server.spotlight),
    participants: [person('ben'), person('cy')],
    messages: [],
    waiting: [],
    resumeToken: 'resume',
    iceServers: [],
    mediaKept: true,
  });
  const dmeet = new DMeet({
    serverUrl: 'ws://test',
    logLevel: 'silent',
    telemetry: false,
    webrtc: {
      WebSocket: FakeSocket as unknown as typeof WebSocket,
      RTCPeerConnection: FakePeerConnection as unknown as typeof RTCPeerConnection,
      MediaStream: class {} as unknown as typeof MediaStream,
      mediaDevices: {} as MediaDevices,
    },
  });
  const meeting = dmeet.meeting('room');
  await meeting.join({ displayName: 'Me', audio: false, video: false });
  return { meeting, server, socket: () => sockets.at(-1)! };
}

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const requests = (s: FakeSocket, method: string) => s.sent.filter((m) => m.method === method).map((m) => m.params);
const rejectsWith = (p: Promise<unknown>, code: string, errorId?: number) =>
  assert.rejects(p, (err: unknown) => err instanceof DMeetError && err.code === code && (errorId === undefined || err.errorId === errorId));

// ---------------------------------------------------------------- tests

describe('spotlight', () => {
  it('reads the spotlight from the meeting: raw ids, and the people who are here', async () => {
    const { meeting } = await joined('host', ['ben', 'gone']);
    assert.deepEqual(meeting.spotlightIds, ['ben', 'gone']);
    assert.deepEqual(
      meeting.spotlight.map((p) => p.id),
      ['ben'],
    );
    await meeting.leave();
  });

  it('treats a server without spotlight as nobody spotlighted', async () => {
    const { meeting } = await joined('host', undefined);
    assert.deepEqual(meeting.spotlightIds, []);
    assert.deepEqual(meeting.spotlight, []);
    await meeting.leave();
  });

  it('sends set-spotlight and clear-spotlight for hosts', async () => {
    const { meeting, socket } = await joined('host');
    await meeting.spotlightParticipant('ben');
    await meeting.removeSpotlight('ben');
    await meeting.clearSpotlight();
    assert.deepEqual(requests(socket(), 'set-spotlight'), [
      { participantId: 'ben', on: true },
      { participantId: 'ben', on: false },
    ]);
    assert.equal(requests(socket(), 'clear-spotlight').length, 1);
    await meeting.leave();
  });

  it('refuses a participant before sending anything', async () => {
    const { meeting, socket } = await joined('participant');
    await rejectsWith(meeting.spotlightParticipant('ben'), 'forbidden', 21002);
    await rejectsWith(meeting.clearSpotlight(), 'forbidden', 21002);
    assert.equal(requests(socket(), 'set-spotlight').length, 0);
    await meeting.leave();
  });

  it('rejects with invalid-request on a server without the method', async () => {
    const { meeting } = await joined('host');
    failing = { 'set-spotlight': { code: 'invalid-request', message: 'Unknown method "set-spotlight".' } };
    await rejectsWith(meeting.spotlightParticipant('ben'), 'invalid-request');
    await meeting.leave();
  });

  it('fires spotlightChanged when meeting-updated changes it, not for other changes', async () => {
    const { meeting, socket } = await joined('host');
    const seen: string[][] = [];
    meeting.on('spotlightChanged', (e) => seen.push(e.participantIds));
    socket().event('meeting-updated', info(['ben']));
    socket().event('meeting-updated', { ...info(['ben']), locked: true });
    socket().event('meeting-updated', info([]));
    assert.deepEqual(seen, [['ben'], []]);
    await meeting.leave();
  });

  it('fires spotlightChanged after a reconnect whose snapshot differs', async () => {
    const { meeting, server, socket } = await joined('host', []);
    const seen: { ids: string[]; names: string[] }[] = [];
    meeting.on('spotlightChanged', (e) => seen.push({ ids: e.participantIds, names: e.participants.map((p) => p.id) }));
    server.spotlight = ['cy']; // changed while we were away
    socket().close(1006, 'network change');
    for (let i = 0; i < 40 && meeting.state !== 'joined'; i++) await tick(50);
    for (let i = 0; i < 40 && meeting.state === 'joined' && !seen.length; i++) await tick(50);
    assert.equal(meeting.state, 'joined');
    assert.deepEqual(seen, [{ ids: ['cy'], names: ['cy'] }]);
    await meeting.leave();
  });
});

describe('screen share limited to hosts', () => {
  const hostsOnly = { ...info([]), features: { chat: true, reactions: true, screenShare: 'hosts' as const } };

  it('refuses a participant with forbidden before the screen picker opens', async () => {
    const { meeting, socket } = await joined('participant');
    assert.equal(meeting.canShareScreen, true);
    socket().event('meeting-updated', hostsOnly);
    assert.equal(meeting.canShareScreen, false);
    const publishes = requests(socket(), 'publish').length;
    // No getDisplayMedia in this fake: reaching the picker would fail with another code.
    await rejectsWith(meeting.startScreenShare(), 'forbidden', 21301);
    assert.equal(requests(socket(), 'publish').length, publishes);
    await meeting.leave();
  });

  it('lets hosts and co-hosts share', async () => {
    const { meeting, socket } = await joined('cohost');
    socket().event('meeting-updated', hostsOnly);
    assert.equal(meeting.canShareScreen, true);
    await meeting.leave();
  });
});

describe("default video quality ('*')", () => {
  const qualities = (s: FakeSocket) => requests(s, 'set-video-quality') as { participantId: string; quality: VideoQuality }[];

  it("sends '*' once, and again after a reconnect", async () => {
    const { meeting, socket } = await joined('participant');
    await meeting.setVideoQuality('*', 'low');
    await meeting.setVideoQuality('*', 'low'); // unchanged: not sent again
    assert.deepEqual(qualities(socket()), [{ participantId: '*', quality: 'low' }]);
    const first = socket();
    first.close(1006, 'network change');
    for (let i = 0; i < 40 && (meeting.state !== 'joined' || socket() === first); i++) await tick(50);
    await tick(20);
    assert.notEqual(socket(), first);
    assert.deepEqual(qualities(socket()), [{ participantId: '*', quality: 'low' }]);
    await meeting.leave();
  });

  it("forgets the default when the server refuses '*' (older servers)", async () => {
    const { meeting } = await joined('participant');
    failing = { 'set-video-quality': { code: 'not-found', message: 'That person is not in the meeting.' } };
    await rejectsWith(meeting.setVideoQuality('*', 'low'), 'not-found');
    assert.equal((meeting as unknown as { defaultWish: VideoQuality | null }).defaultWish, null);
    await meeting.leave();
  });

  it("a network cap change sends '*' and the explicit wishes, not one request per person", async () => {
    const { meeting, socket } = await joined('participant');
    await meeting.setVideoQuality('*', 'high');
    await meeting.setVideoQuality('ben', 'high');
    socket().event('subscriber-offer', { sdp: 'offer', streams: [] }); // gives us a receiving connection to read stats from
    await tick(20);
    const before = qualities(socket()).length;
    const internals = meeting as unknown as { networkCap: { quality: VideoQuality; update(): VideoQuality }; checkNetworkQuality(): Promise<void> };
    const cap = { quality: 'high' as VideoQuality, update: () => (cap.quality = 'medium') };
    internals.networkCap = cap;
    await internals.checkNetworkQuality();
    await tick(20);
    assert.deepEqual(qualities(socket()).slice(before), [
      { participantId: '*', quality: 'medium' },
      { participantId: 'ben', quality: 'medium' },
    ]);
    await meeting.leave();
  });
});
