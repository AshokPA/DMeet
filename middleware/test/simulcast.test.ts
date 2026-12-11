import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import pino from 'pino';
import type { MediaConnection, MediaHandle } from '../src/media/client.js';
import { Meeting } from '../src/meetings/meeting.js';
import type { Participant } from '../src/meetings/participant.js';
import type { ClientConnection } from '../src/signaling/client-connection.js';

let nextFeed = 100;
const sentToMedia: Record<string, unknown>[] = [];
function fakeHandle(): MediaHandle {
  const h = new EventEmitter() as unknown as MediaHandle & EventEmitter;
  Object.assign(h, {
    message: async (body: Record<string, unknown>) => {
      sentToMedia.push(body);
      return { data: body.request === 'join' ? { id: nextFeed++, private_id: 1 } : {} };
    },
    trickle: async () => undefined,
    detach: async () => undefined,
  });
  return h;
}
const media = {
  createSession: async () => Object.assign(new EventEmitter(), { attach: async () => fakeHandle(), destroy: async () => undefined }),
} as unknown as MediaConnection;
const fakeClient = () =>
  ({ id: `c${Math.random()}`, isClosed: false, attach() {}, detach() {}, setWaiting() {}, clearWaiting() {}, send() {}, sendRaw() {}, close() {} }) as unknown as ClientConnection;

/** Ana and Ben in a meeting; Ben publishes a camera on mid "1" (in three sizes unless oneSize), and Ana's subscription carries it on mid "3". */
async function setup({ oneSize = false } = {}) {
  const control = fakeHandle();
  const m = new Meeting('sim-room', { media, control: () => control, log: pino({ level: 'silent' }), onActive() {}, onEmpty() {}, onEnded() {} });
  const params = (displayName: string) => ({ meetingId: 'sim-room', displayName, micMuted: true, cameraOff: false }) as never;
  const ana = await m.join(fakeClient(), params('Ana'));
  const ben = await m.join(fakeClient(), params('Ben'));
  assert.equal(ana.status, 'joined');
  const internals = m as unknown as { participants: Map<string, Participant>; applySubscribedStreams(p: Participant, s: unknown[]): void };
  const a = internals.participants.get((ana as { self: { id: string } }).self.id)!;
  const b = internals.participants.get((ben as { self: { id: string } }).self.id)!;
  b.streams = [{ mid: '1', kind: 'video', source: 'camera' }];
  b.simulcast = !oneSize;
  const subscriber = fakeHandle();
  a.media!.subscriber = subscriber;
  const subscribe = () => internals.applySubscribedStreams(a, [{ type: 'video', feed_id: b.media!.feedId, feed_mid: '1', mid: 3 }]);
  return { m, a, b, subscribe };
}

const configures = () => sentToMedia.filter((s) => s.request === 'configure' && Array.isArray(s.streams));

describe('simulcast', () => {
  it('sends the media server the layer a viewer asks for (low is the smallest, 0)', async () => {
    const { m, a, b, subscribe } = await setup();
    subscribe();
    sentToMedia.length = 0;
    await m.setVideoQuality(a, b.id, 'low');
    await m.setVideoQuality(a, b.id, 'low'); // same again: nothing new sent
    await m.setVideoQuality(a, b.id, 'high');
    assert.deepEqual(
      configures().map((c) => c.streams),
      [[{ mid: '3', substream: 0 }], [{ mid: '3', substream: 2 }]],
    );
  });

  it('sends nothing for someone who sends one size', async () => {
    const { m, a, b, subscribe } = await setup({ oneSize: true });
    subscribe();
    sentToMedia.length = 0;
    await m.setVideoQuality(a, b.id, 'low');
    assert.equal(configures().length, 0);
  });

  it('applies a quality asked for before the camera was subscribed, once it is', async () => {
    const { m, a, b, subscribe } = await setup();
    sentToMedia.length = 0;
    await m.setVideoQuality(a, b.id, 'medium');
    assert.equal(configures().length, 0);
    subscribe();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(
      configures().map((c) => c.streams),
      [[{ mid: '3', substream: 1 }]],
    );
  });
});

describe("default quality ('*')", () => {
  /** Ana receives Ben (mid 3) and Cy (mid 4), both sending three sizes. */
  async function three() {
    const control = fakeHandle();
    const m = new Meeting('sim-default', { media, control: () => control, log: pino({ level: 'silent' }), onActive() {}, onEmpty() {}, onEnded() {} });
    const params = (displayName: string) => ({ meetingId: 'sim-default', displayName, micMuted: true, cameraOff: false }) as never;
    const ids: string[] = [];
    for (const name of ['Ana', 'Ben', 'Cy']) ids.push(((await m.join(fakeClient(), params(name))) as { self: { id: string } }).self.id);
    const internals = m as unknown as { participants: Map<string, Participant>; applySubscribedStreams(p: Participant, s: unknown[]): void };
    const [a, b, c] = ids.map((id) => internals.participants.get(id)!) as [Participant, Participant, Participant];
    for (const p of [b, c]) {
      p.streams = [{ mid: '1', kind: 'video', source: 'camera' }];
      p.simulcast = true;
    }
    a.media!.subscriber = fakeHandle();
    const ben = { type: 'video', feed_id: b.media!.feedId, feed_mid: '1', mid: 3 };
    const cy = { type: 'video', feed_id: c.media!.feedId, feed_mid: '1', mid: 4 };
    const subscribe = (...streams: unknown[]) => internals.applySubscribedStreams(a, streams);
    return { m, a, b, c, ben, cy, subscribe };
  }

  it('sets every camera without a wish in one request; an explicit wish wins', async () => {
    const { m, a, b, ben, cy, subscribe } = await three();
    subscribe(ben, cy);
    await m.setVideoQuality(a, b.id, 'high');
    sentToMedia.length = 0;
    await m.setVideoQuality(a, '*', 'low');
    await m.setVideoQuality(a, '*', 'low'); // same again: nothing new sent
    assert.deepEqual(
      configures().map((c) => c.streams),
      [[{ mid: '4', substream: 0 }]],
    );
  });

  it('starts a camera subscribed later at the default', async () => {
    const { m, a, ben, cy, subscribe } = await three();
    subscribe(ben);
    await m.setVideoQuality(a, '*', 'low');
    sentToMedia.length = 0;
    subscribe(ben, cy);
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(
      configures().map((c) => c.streams),
      [[{ mid: '4', substream: 0 }]],
    );
  });
});
