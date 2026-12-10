import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DMeet } from '../src/dmeet.js';
import type { JoinedResult, ParticipantInfo } from '../src/protocol.js';

// ---------------------------------------------------------------- a fake DMeet server and fake WebRTC

type Sent = { id: number; method: string; params: Record<string, unknown> };
/** How the server answers each join, in order; the last answer repeats. 'ok' joins. */
let joinAnswers: ('ok' | { code: string; message: string; errorId?: number; ref?: string })[] = [];
let joins = 0;

class FakeSocket {
  readyState = 0;
  onopen?: () => void;
  onmessage?: (ev: { data: string }) => void;
  onerror?: () => void;
  onclose?: (ev: { code: number; reason: string }) => void;
  static last: FakeSocket | null = null;
  constructor() {
    FakeSocket.last = this;
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.();
    });
  }
  send(text: string) {
    const msg = JSON.parse(text) as Sent;
    let reply: unknown = { type: 'response', id: msg.id, ok: true, result: msg.method === 'publish' ? { sdp: 'answer' } : {} };
    if (msg.method === 'join') {
      const answer = joinAnswers[Math.min(joins++, joinAnswers.length - 1)]!;
      reply = answer === 'ok' ? { type: 'response', id: msg.id, ok: true, result: joined() } : { type: 'response', id: msg.id, ok: false, error: answer };
    }
    setTimeout(() => this.onmessage?.({ data: JSON.stringify(reply) }));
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

const me: ParticipantInfo = {
  id: 'me',
  displayName: 'Me',
  role: 'participant',
  joinedAt: 0,
  micMuted: true,
  cameraOff: true,
  screenSharing: false,
  handRaised: false,
  reconnecting: false,
  streams: [],
};
const joined = (): JoinedResult => ({
  status: 'joined',
  self: me,
  meeting: { id: 'room', title: 'Room', locked: false, waitingRoomEnabled: false, startedAt: 0 },
  participants: [],
  messages: [],
  waiting: [],
  resumeToken: 'resume',
  iceServers: [],
  mediaKept: true,
});

async function inMeeting() {
  joins = 0;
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
  return meeting;
}
const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- tests

describe('reconnecting after the connection drops', () => {
  it('stops at once when the meeting no longer exists', async () => {
    joinAnswers = ['ok', { code: 'meeting-ended', message: 'This meeting has ended.', errorId: 20002, ref: 'AB12CD34EF' }];
    const meeting = await inMeeting();
    let endError: string | undefined;
    let endId: number | undefined;
    let endRef: string | undefined;
    meeting.on('ended', ({ error }) => {
      endError = error?.code;
      endId = error?.errorId;
      endRef = error?.ref;
    });
    FakeSocket.last!.close(1006, 'network change');
    for (let i = 0; i < 40 && meeting.state !== 'ended'; i++) await tick(50);
    assert.equal(meeting.state, 'ended');
    assert.equal(joins, 2, 'one try, no retries');
    assert.equal(endError, 'meeting-ended', 'the refusal is the end error');
    assert.equal(endId, 20002);
    assert.equal(endRef, 'AB12CD34EF');
  });

  it("keeps trying while the server can't check the meeting yet, then gets back in", async () => {
    joinAnswers = ['ok', { code: 'service-unavailable', message: 'Try again shortly.' }, 'ok'];
    const meeting = await inMeeting();
    FakeSocket.last!.close(1006, 'network change');
    for (let i = 0; i < 80 && !(meeting.state === 'joined' && joins >= 3); i++) await tick(50);
    assert.equal(meeting.state, 'joined');
    assert.equal(joins, 3);
    await meeting.leave();
  });
});
