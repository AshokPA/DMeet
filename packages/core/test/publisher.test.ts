import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DMeetError } from '../src/errors.js';
import { Publisher, encodingFor } from '../src/media/publisher.js';
import type { PublishedStream } from '../src/protocol.js';
import type { WebRTCImplementation } from '../src/webrtc.js';

describe('send priorities', () => {
  it('sends voice before video when bandwidth runs short', () => {
    assert.deepEqual(encodingFor('audio'), { priority: 'high', networkPriority: 'high' });
    assert.deepEqual(encodingFor('video'), { priority: 'low', networkPriority: 'low' });
  });
});

/** Enough of RTCPeerConnection for offers, mids and rollback. */
class FakeTransceiver {
  mid: string | null = null;
  stopped = false;
  direction: RTCRtpTransceiverDirection = 'sendonly';
  sender = { replaceTrack: async () => undefined };
  constructor(readonly kind: string) {}
  stop() {
    this.stopped = true;
  }
}
class FakePeerConnection {
  static last: FakePeerConnection;
  constructor() {
    FakePeerConnection.last = this;
  }
  signalingState: RTCSignalingState = 'stable';
  connectionState = 'new';
  localDescription: { type: string; sdp: string } | null = null;
  onicecandidate: unknown = null;
  onconnectionstatechange: unknown = null;
  all: FakeTransceiver[] = [];
  private agreed = new Set<FakeTransceiver>();
  addTransceiver(trackOrKind: string | { kind: string }) {
    const t = new FakeTransceiver(typeof trackOrKind === 'string' ? trackOrKind : trackOrKind.kind);
    this.all.push(t);
    return t;
  }
  async createOffer() {
    return { type: 'offer', sdp: `v=0 m-lines=${this.all.filter((t) => !t.stopped).length}` };
  }
  async setLocalDescription(d: { type: string; sdp?: string }) {
    if (d.type === 'rollback') {
      // As in the spec: transceivers added since the last agreed state lose their mid.
      for (const t of this.all) if (!this.agreed.has(t)) t.mid = null;
      this.signalingState = 'stable';
      return;
    }
    this.all.forEach((t, i) => {
      if (!t.stopped && t.mid === null) t.mid = String(i);
    });
    this.localDescription = { type: d.type, sdp: d.sdp ?? '' };
    this.signalingState = 'have-local-offer';
  }
  async setRemoteDescription() {
    for (const t of this.all) if (!t.stopped) this.agreed.add(t);
    this.signalingState = 'stable';
  }
  close() {}
}

const silent = { debug() {}, info() {}, warn() {}, error() {} };
const impl = { RTCPeerConnection: FakePeerConnection } as unknown as WebRTCImplementation;
const track = (kind: string) => ({ kind }) as unknown as MediaStreamTrack;

/** A server that, like a "hosts only" meeting for a participant, refuses any new screen. */
function refusingScreen() {
  const published: PublishedStream[][] = [];
  return {
    published,
    signaling: {
      request: async (method: string, params: { streams?: PublishedStream[] }) => {
        if (method !== 'publish') return {};
        published.push(params.streams ?? []);
        if (params.streams?.some((s) => s.source === 'screen')) throw new DMeetError('forbidden', 'Only hosts can share their screen in this meeting.');
        return { sdp: 'answer' };
      },
    } as never,
  };
}

describe('screen share refused by the server', () => {
  it('rejects with forbidden and leaves no screen behind for the next renegotiation', async () => {
    const server = refusingScreen();
    const publisher = new Publisher(impl, [], server.signaling, silent);
    await publisher.start(track('audio'), track('video'));

    await assert.rejects(publisher.startScreen(track('video'), track('audio')), (e: DMeetError) => e.code === 'forbidden');
    assert.equal(publisher.sourceOf('2'), undefined, 'the screen transceiver is gone');

    // The network changes: the ICE restart must not offer the refused screen again.
    await publisher.restartIce();
    assert.deepEqual(
      server.published.at(-1)!.map((s) => s.source),
      ['microphone', 'camera'],
    );
  });
});

/** A server that accepts every offer and remembers what was published. */
function accepting() {
  const published: PublishedStream[][] = [];
  return {
    published,
    signaling: {
      request: async (method: string, params: { streams?: PublishedStream[] }) => {
        if (method === 'publish') published.push(params.streams ?? []);
        return { sdp: 'answer' };
      },
    } as never,
  };
}

describe('sharing the screen a second time', () => {
  it("sends the new screen on the first share's m-line and mid", async () => {
    const server = accepting();
    const publisher = new Publisher(impl, [], server.signaling, silent);
    await publisher.start(track('audio'), track('video'));
    const pc = FakePeerConnection.last;

    await publisher.startScreen(track('video'), null);
    const screen = server.published.at(-1)!.find((s) => s.source === 'screen');
    assert.ok(screen, 'the first share is published');

    await publisher.stopScreen();
    assert.deepEqual(
      server.published.at(-1)!.map((s) => s.source),
      ['microphone', 'camera'],
      'the stopped share is not published',
    );
    // A stopped transceiver frees its m-line, and the browser would put the next share there under
    // a new mid, which the media server refuses. It must stay, inactive.
    assert.equal(
      pc.all.some((t) => t.stopped),
      false,
      'no transceiver is stopped',
    );

    await publisher.startScreen(track('video'), null);
    assert.deepEqual(
      server.published.at(-1)!.find((s) => s.source === 'screen'),
      screen,
      'the second share uses the same mid',
    );
    assert.equal(pc.all.length, 3, 'no new transceiver');
  });
});
