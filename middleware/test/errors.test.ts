import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import pino from 'pino';
import { WebSocket } from 'ws';
import { REF_PATTERN } from '@dmeet/contracts';
import { COHOST_CANNOT_STOP_HOST_SHARE, REMOVED_FROM_MEETING, UNMUTE_NOT_ALLOWED } from '@dmeet/core/errors';
import { RequestError } from '../src/errors.js';
import type { MeetingRegistry } from '../src/meetings/registry.js';
import { ClientConnection } from '../src/signaling/client-connection.js';

type Answer = { id: number; ok: boolean; error?: { code: string; message: string; errorId?: number; ref?: string; params?: Record<string, unknown> } };
type LogLine = { level: number; msg: string; errorId?: number; code?: string; ref?: string; method?: string; params?: unknown };

/** A ClientConnection on a fake socket, with its answers and its log lines. */
function connect(registry: Partial<MeetingRegistry> = {}) {
  const ws = Object.assign(new EventEmitter(), {
    readyState: WebSocket.OPEN as number,
    sent: [] as string[],
    send(text: string) {
      this.sent.push(text);
    },
    close() {
      this.readyState = WebSocket.CLOSED;
    },
    ping() {},
    terminate() {},
  });
  const lines: LogLine[] = [];
  const log = pino({ level: 'debug' }, { write: (s: string) => void lines.push(JSON.parse(s) as LogLine) });
  new ClientConnection(ws as unknown as WebSocket, registry as MeetingRegistry, log, '127.0.0.1');
  let next = 1;
  return {
    lines,
    answers: () => ws.sent.map((s) => JSON.parse(s) as Answer),
    async request(method: string, params: unknown = {}): Promise<Answer> {
      const id = next++;
      ws.emit('message', Buffer.from(JSON.stringify({ type: 'request', id, method, params })));
      for (let i = 0; i < 50; i++) {
        const answer = ws.sent.map((s) => JSON.parse(s) as Answer).find((a) => a.id === id);
        if (answer) return answer;
        await new Promise((r) => setImmediate(r));
      }
      throw new Error(`no answer to ${method}`);
    },
  };
}

const JOIN = { meetingId: 'room-1', displayName: 'Ana', micMuted: true, cameraOff: true };

describe('error answers on the WebSocket', () => {
  it('gives each failed request an error id and a ref that is also in the log line', async () => {
    const c = connect();
    const answer = await c.request('send-chat', { text: 'hi', toId: null });
    assert.equal(answer.ok, false);
    assert.equal(answer.error?.errorId, 21001);
    assert.equal(answer.error?.code, 'not-joined');
    assert.match(answer.error?.ref ?? '', REF_PATTERN);
    const line = c.lines.find((l) => l.ref === answer.error?.ref);
    assert.ok(line, 'the log line carries the same ref');
    assert.equal(line.errorId, 21001);
    assert.equal(line.method, 'send-chat');
    assert.equal(line.level, 30, 'an expected refusal is logged at info');
  });

  it('gives every failure its own ref', async () => {
    const c = connect();
    const a = await c.request('no-such-method');
    const b = await c.request('no-such-method');
    assert.equal(a.error?.errorId, 90101);
    assert.notEqual(a.error?.ref, b.error?.ref);
  });

  it('sends the bad field as a param but never logs params', async () => {
    const c = connect();
    const answer = await c.request('join', { ...JOIN, displayName: '' });
    assert.equal(answer.error?.errorId, 90102);
    assert.deepEqual(answer.error?.params, { field: 'displayName' });
    const line = c.lines.find((l) => l.ref === answer.error?.ref);
    assert.ok(line);
    assert.equal(line.params, undefined);
  });

  it('turns an unexpected failure into 50001, logged at error level', async () => {
    const c = connect({
      get: () => {
        throw new Error('registry exploded');
      },
    });
    const answer = await c.request('join', JOIN);
    assert.equal(answer.error?.errorId, 50001);
    assert.equal(answer.error?.code, 'internal-error');
    assert.ok(!answer.error?.message.includes('exploded'), 'internal detail stays on the server');
    const line = c.lines.find((l) => l.ref === answer.error?.ref);
    assert.ok(line);
    assert.equal(line.level, 50);
  });

  it('sends the host-control refusals (20007, 21103, 21302) with their id, code and a ref', async () => {
    for (const def of [REMOVED_FROM_MEETING, UNMUTE_NOT_ALLOWED, COHOST_CANNOT_STOP_HOST_SHARE]) {
      const c = connect({
        get: () => {
          throw new RequestError(def);
        },
      });
      const answer = await c.request('join', JOIN);
      assert.equal(answer.error?.errorId, def.id);
      assert.equal(answer.error?.code, def.code);
      assert.match(answer.error?.ref ?? '', REF_PATTERN);
    }
  });

  it('refuses a flood with 41001, without a ref or a log line', async () => {
    const c = connect();
    let refused: Answer | undefined;
    for (let i = 0; i < 30 && !refused; i++) {
      const answer = await c.request('send-reaction', { emoji: 'x' });
      if (answer.error?.errorId === 41001) refused = answer;
    }
    assert.ok(refused, 'the broadcast limit refused a request');
    assert.equal(refused.error?.code, 'rate-limited');
    assert.equal(refused.error?.ref, undefined);
    assert.equal(c.lines.filter((l) => l.errorId === 41001).length, 0, 'refusals are counted in metrics, not logged');
  });
});
