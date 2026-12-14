import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import pino from 'pino';
import { PLATFORM_MEETING_DEFAULTS, type MeetingPolicy } from '@dmeet/contracts';
import { RequestError } from '../src/errors.js';
import type { MediaConnection, MediaHandle } from '../src/media/client.js';
import { Meeting } from '../src/meetings/meeting.js';
import { ANONYMOUS, type Participant, type Identity } from '../src/meetings/participant.js';
import type { ClientConnection } from '../src/signaling/client-connection.js';

/** Fakes shared by the host-control tests: a meeting with a fake media server and fake sockets. */
/** Everything sent to the media server, in order, across every handle. */
export type MediaCall = Record<string, unknown>;
let nextFeed = 1000;
export function fakeHandle(log: MediaCall[]): MediaHandle {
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

export type Sent = { event: string; data: unknown };
export function fakeClient(): ClientConnection & { sent: Sent[] } {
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

export const POLICY: MeetingPolicy = { meetingId: 'm-1', orgId: 'o-1', title: 'Test', ticketRequired: false, settings: { ...PLATFORM_MEETING_DEFAULTS, waitingRoom: false } };
export const member = (userId: string, ticketRole: Identity['ticketRole'] = null): Identity => ({
  ...ANONYMOUS,
  kind: 'member',
  userId,
  orgId: 'o-1',
  joinMethod: 'ticket',
  bypassLobby: true,
  ticketRole,
});
export const HOST = member('u-host', 'host');

export type Internals = { participants: Map<string, Participant>; resumable: Map<string, unknown>; syncSubscriptions(p: Participant): Promise<void> };

export function setup(policy: MeetingPolicy = POLICY) {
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

export const params = (displayName: string, micMuted = true) => ({ meetingId: 'hc-room', displayName, micMuted, cameraOff: true }) as never;

export async function join(m: Meeting, name: string, identity: Identity = ANONYMOUS, micMuted = true) {
  const client = fakeClient();
  const result = await m.join(client, params(name, micMuted), identity);
  assert.equal(result.status, 'joined');
  return { client, p: client.participant!, result: result as { self: { micMuted: boolean }; blocked?: unknown[]; meeting: { features: Record<string, unknown> } } };
}

/** Publishes a microphone (mid 0), and the screen (mid 2, 3) when asked, and marks the media up. */
export async function publish(m: Meeting, p: Participant, screen = false) {
  const streams = [{ mid: '0', kind: 'audio' as const, source: 'microphone' as const }];
  if (screen) streams.push({ mid: '2', kind: 'video' as const, source: 'screen' as never }, { mid: '3', kind: 'audio' as const, source: 'screen-audio' as never });
  await m.publish(p, 'v=0', streams);
  p.mediaUp = true;
}

export const rejectsWith = (p: Promise<unknown> | (() => unknown), errorId: number) =>
  assert.rejects(
    async () => (typeof p === 'function' ? p() : p),
    (err: unknown) => err instanceof RequestError && err.errorId === errorId,
  );
export const events = (client: { sent: Sent[] }, name: string) => client.sent.filter((s) => s.event === name).map((s) => s.data);
export const tick = () => new Promise((r) => setImmediate(r));
