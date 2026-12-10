import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DMeetError } from '../src/errors.js';
import { createLogger } from '../src/logger.js';
import { SignalingClient } from '../src/signaling.js';

/** A WebSocket the test drives: it records what the SDK sends and lets the test answer. */
class FakeSocket {
  static last: FakeSocket;
  readyState = 0;
  sent: { id: number; method: string; params: unknown }[] = [];
  onopen?: () => void;
  onmessage?: (ev: { data: string }) => void;
  onerror?: () => void;
  onclose?: (ev: { code: number; reason: string }) => void;
  constructor(
    readonly url: string,
    readonly protocol: string,
  ) {
    FakeSocket.last = this;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  receive(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  close(code = 1000, reason = '') {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

const log = createLogger('silent');
const client = (timeoutMs = 1000) => new SignalingClient('ws://test', FakeSocket as unknown as typeof WebSocket, timeoutMs, log);

async function connected(timeoutMs?: number) {
  const c = client(timeoutMs);
  const ready = c.connect();
  FakeSocket.last.open();
  await ready;
  return { c, ws: FakeSocket.last };
}

describe('SignalingClient', () => {
  it('speaks the dmeet.v1 protocol and matches answers to requests by id', async () => {
    const { c, ws } = await connected();
    assert.equal(ws.protocol, 'dmeet.v1');
    const a = c.request('set-hand', { raised: true });
    const b = c.request('set-hand', { raised: false });
    const [first, second] = ws.sent;
    ws.receive({ type: 'response', id: second!.id, ok: true, result: { which: 'b' } });
    ws.receive({ type: 'response', id: first!.id, ok: true, result: { which: 'a' } });
    assert.deepEqual(await a, { which: 'a' });
    assert.deepEqual(await b, { which: 'b' });
  });

  it('rejects with a DMeetError carrying the server code', async () => {
    const { c, ws } = await connected();
    const p = c.request('mute-all', {});
    ws.receive({ type: 'response', id: ws.sent[0]!.id, ok: false, error: { code: 'forbidden', message: 'Only hosts' } });
    await assert.rejects(p, (err: unknown) => err instanceof DMeetError && err.code === 'forbidden');
  });

  it('times out a request the server never answers', async () => {
    const { c } = await connected(20);
    await assert.rejects(c.request('set-hand', { raised: true }), (err: unknown) => err instanceof DMeetError && err.code === 'timeout' && err.errorId === 40004);
  });

  it('fails pending requests when the socket drops, and reports the close', async () => {
    const { c, ws } = await connected();
    const closes: { intentional: boolean }[] = [];
    c.on('close', (e) => closes.push(e));
    const p = c.request('set-hand', { raised: true });
    ws.close(1006, 'gone');
    await assert.rejects(p, (err: unknown) => err instanceof DMeetError && err.code === 'connection-failed' && err.errorId === 40002);
    assert.deepEqual(
      closes.map((x) => x.intentional),
      [false],
    );
  });

  it('refuses requests before connecting, and a failed connect rejects', async () => {
    const c = client();
    await assert.rejects(c.request('set-hand', { raised: true }), (err: unknown) => err instanceof DMeetError && err.code === 'connection-failed' && err.errorId === 40003);
    const p = c.connect();
    FakeSocket.last.close(1006, '');
    await assert.rejects(p, (err: unknown) => err instanceof DMeetError && err.code === 'connection-failed' && err.errorId === 40001);
  });

  it('keeps the error id, ref and params of a server error', async () => {
    const { c, ws } = await connected();
    const p = c.request('send-chat', { text: 'hi' });
    ws.receive({
      type: 'response',
      id: ws.sent[0]!.id,
      ok: false,
      error: { code: 'forbidden', message: 'Chat is turned off in this meeting.', errorId: 21101, ref: '7KQ2M9XD4P', params: { n: 1, bad: { x: 1 } } },
    });
    await assert.rejects(p, (err: unknown) => {
      assert.ok(err instanceof DMeetError);
      assert.equal(err.errorId, 21101);
      assert.equal(err.ref, '7KQ2M9XD4P');
      assert.deepEqual(err.params, { n: 1 });
      return true;
    });
  });

  it('leaves the new fields undefined for an older server', async () => {
    const { c, ws } = await connected();
    const p = c.request('mute-all', {});
    ws.receive({ type: 'response', id: ws.sent[0]!.id, ok: false, error: { code: 'forbidden', message: 'Only hosts' } });
    await assert.rejects(p, (err: unknown) => err instanceof DMeetError && err.errorId === undefined && err.ref === undefined && err.params === undefined);
  });

  it('fails pending requests with 40005 when the app closes the connection', async () => {
    const { c } = await connected();
    const p = c.request('set-hand', { raised: true });
    c.close();
    await assert.rejects(p, (err: unknown) => err instanceof DMeetError && err.errorId === 40005);
  });

  it('passes events on and ignores messages that are not JSON', async () => {
    const { c, ws } = await connected();
    const events: string[] = [];
    c.on('event', (e) => events.push(e.event));
    ws.onmessage?.({ data: 'not json' });
    ws.receive({ type: 'event', event: 'hand-raised', data: {} });
    assert.deepEqual(events, ['hand-raised']);
  });
});
