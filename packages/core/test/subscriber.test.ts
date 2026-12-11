import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DMeetError } from '../src/errors.js';
import { Subscriber } from '../src/media/subscriber.js';
import type { WebRTCImplementation } from '../src/webrtc.js';

/** Enough of RTCPeerConnection to answer an offer. */
class FakePeerConnection {
  localDescription: { type: string; sdp: string } | null = null;
  onicecandidate: unknown = null;
  ontrack: unknown = null;
  onconnectionstatechange: unknown = null;
  connectionState = 'new';
  async setRemoteDescription() {}
  async createAnswer() {
    return { type: 'answer', sdp: 'v=0' };
  }
  async setLocalDescription(d: { type: string; sdp: string }) {
    this.localDescription = d;
  }
  getTransceivers() {
    return [];
  }
  close() {}
}

const impl = { RTCPeerConnection: FakePeerConnection } as unknown as WebRTCImplementation;

function setup() {
  const errors: unknown[][] = [];
  const log = { debug() {}, info() {}, warn() {}, error: (...args: unknown[]) => errors.push(args) };
  let rejectAnswer!: (err: Error) => void;
  const signaling = {
    request: () =>
      new Promise<never>((_, reject) => {
        rejectAnswer = reject;
      }),
  };
  const sub = new Subscriber(impl, [], signaling as never, log as never);
  return { sub, errors, rejectAnswer: (err: Error) => rejectAnswer(err) };
}

describe('subscriber negotiation', () => {
  it('logs a failed negotiation while in the meeting', async () => {
    const { sub, errors, rejectAnswer } = setup();
    const done = sub.handleOffer('v=0', []).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 0));
    rejectAnswer(new DMeetError('connection-lost', 'Connection closed.'));
    await done;
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(errors.length, 1);
  });

  it('stays quiet when leaving the meeting cuts a negotiation short', async () => {
    const { sub, errors, rejectAnswer } = setup();
    const done = sub.handleOffer('v=0', []).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 0));
    sub.close();
    rejectAnswer(new DMeetError('connection-lost', 'Connection closed.'));
    await done;
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(errors.length, 0);
  });
});
