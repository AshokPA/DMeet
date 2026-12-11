import { createHash, randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import { WebSocket } from 'ws';
import type { EventMessage, EventName, Events, ResponseMessage } from '@dmeet/core/protocol';
import { MEETING_SERVER_INTERNAL, TOO_MANY_MEETING_REQUESTS } from '@dmeet/core/errors';
import { newRef } from '@dmeet/contracts';
import { RequestError } from '../errors.js';
import type { Meeting } from '../meetings/meeting.js';
import type { Participant } from '../meetings/participant.js';
import type { MeetingRegistry } from '../meetings/registry.js';
import { config } from '../config.js';
import { metrics } from '../metrics.js';
import { record } from '../valkey.js';
import { handleRequest, isMethod } from './handlers.js';
import { ABUSE_LIMIT, ABUSE_WINDOW_MS, BROADCAST_LIMIT, TokenBucket, UNLIMITED_METHODS } from './rate-limit.js';

/** Set while this server shuts down: the session end explains the drops. */
export const serverState = { stopping: false };

/** One client WebSocket. Knows which meeting/participant it belongs to, if any. */
export class ClientConnection {
  /** connection_id in Meeting Insights. */
  readonly id = randomUUID();
  /** Where the last join of this socket went, for connection.closed. */
  joinedAs: { sessionId: string; code: string; participantId: string } | null = null;
  readonly userAgent: string | null;
  readonly ipHash: string | null;
  meeting: Meeting | null = null;
  participant: Participant | null = null;
  /** Set while the client sits in a waiting room. */
  waitingIn: { meeting: Meeting; participantId: string } | null = null;
  /** Answered the last ping (dead-connection detection). */
  alive = true;
  /** Request limits for this connection (see rate-limit.ts). */
  private readonly limit = new TokenBucket(config.rateLimit.perSec, config.rateLimit.burst);
  private readonly broadcastLimit = new TokenBucket(BROADCAST_LIMIT.perSec, BROADCAST_LIMIT.burst);
  private refusals: number[] = [];
  readonly log: Logger;

  constructor(
    private readonly ws: WebSocket,
    readonly registry: MeetingRegistry,
    log: Logger,
    remoteAddress: string | undefined,
    userAgent?: string,
  ) {
    this.log = log.child({ conn: this.id.slice(0, 8) });
    this.userAgent = userAgent?.slice(0, 400) ?? null;
    this.ipHash = remoteAddress ? createHash('sha256').update(`ip:${remoteAddress}`).digest('hex').slice(0, 32) : null;
    this.log.debug({ remoteAddress }, 'client connected');
    ws.on('message', (data) => void this.onMessage(data.toString()));
    ws.on('close', (code, reason) => this.onClose(code, reason.toString()));
    ws.on('error', (err) => this.log.warn({ err: err.message }, 'client socket error'));
    ws.on('pong', () => (this.alive = true));
  }

  get isClosed(): boolean {
    return this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING;
  }

  attach(meeting: Meeting, participant: Participant): void {
    this.meeting = meeting;
    this.participant = participant;
    this.waitingIn = null;
  }

  detach(): void {
    this.meeting = null;
    this.participant = null;
  }

  setWaiting(meeting: Meeting, participantId: string): void {
    this.waitingIn = { meeting, participantId };
  }

  clearWaiting(): void {
    this.waitingIn = null;
  }

  send<E extends EventName>(event: E, data: Events[E]): void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const message: EventMessage<E> = { type: 'event', event, data };
    this.ws.send(JSON.stringify(message));
  }

  /** An event already serialized (a broadcast turns it into text once for everyone). */
  sendRaw(text: string): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(text);
  }

  close(code: number, reason: string): void {
    if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) this.ws.close(code, reason);
  }

  /** Called by the ping timer. Returns false if the client stopped answering. */
  ping(): boolean {
    if (!this.alive) {
      this.ws.terminate();
      return false;
    }
    this.alive = false;
    this.ws.ping();
    return true;
  }

  private async onMessage(text: string): Promise<void> {
    // Messages that were already on the way when this socket started closing are ignored.
    if (this.isClosed) return;
    let msg: { type?: unknown; id?: unknown; method?: unknown; params?: unknown };
    try {
      msg = JSON.parse(text);
    } catch {
      this.log.warn('dropped a message that is not JSON');
      return;
    }
    if (msg.type !== 'request' || typeof msg.id !== 'number' || typeof msg.method !== 'string') {
      this.log.warn('dropped a malformed message');
      return;
    }
    const { id, method } = msg;
    if (!this.allow(method)) {
      // No ref and no log line: a flood must not grow the logs (the metrics count it).
      this.respond({ type: 'response', id, ok: false, error: RATE_LIMITED.toWire() });
      return;
    }
    const started = Date.now();
    try {
      const result = await handleRequest(this, method, msg.params ?? {});
      metrics.requests.inc({ method: metricMethod(method), outcome: 'ok' });
      this.respond({ type: 'response', id, ok: true, result } as ResponseMessage);
      if (method !== 'trickle') this.log.debug({ method, ms: Date.now() - started }, 'request ok');
    } catch (err) {
      const error = err instanceof RequestError ? err : new RequestError(MEETING_SERVER_INTERNAL, { cause: err });
      // The ref goes to the client and into this log line, so support can find one from the other.
      const ref = newRef();
      metrics.requests.inc({ method: metricMethod(method), outcome: error.code });
      metrics.errors.inc({ error_id: String(error.errorId) });
      const fields = { method: method.slice(0, 64), errorId: error.errorId, code: error.code, ref };
      // Params aren't logged (they can hold names); the cause is internal detail for support only.
      if (!(err instanceof RequestError)) this.log.error({ ...fields, err }, 'request failed');
      else this.log.info({ ...fields, ...(error.cause === undefined ? {} : { cause: String(error.cause) }) }, error.def.message);
      this.respond({ type: 'response', id, ok: false, error: error.toWire(ref) });
    }
  }

  /** Applies the rate limits. A client that keeps flooding after being refused is disconnected. */
  private allow(method: string): boolean {
    if (UNLIMITED_METHODS.has(method)) return true;
    const ok = this.limit.take() && (!BROADCAST_LIMIT.methods.has(method) || this.broadcastLimit.take());
    if (ok) return true;
    metrics.rateLimited.inc({ method: metricMethod(method) });
    const now = Date.now();
    this.refusals = this.refusals.filter((t) => now - t < ABUSE_WINDOW_MS);
    this.refusals.push(now);
    if (this.refusals.length >= ABUSE_LIMIT) {
      this.log.warn({ method, refusals: this.refusals.length }, 'closing a connection that kept flooding');
      metrics.abusiveClosed.inc();
      this.close(1008, 'too many requests');
    }
    return false;
  }

  private respond(message: ResponseMessage): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  private onClose(code: number, reason: string): void {
    this.log.debug({ code, reason }, 'client disconnected');
    if (this.joinedAs && !serverState.stopping) {
      record({
        type: 'connection.closed',
        sessionId: this.joinedAs.sessionId,
        code: this.joinedAs.code,
        participantId: this.joinedAs.participantId,
        connectionId: this.id,
        data: { code, reason },
      });
    }
    if (this.meeting && this.participant) this.meeting.onClientClosed(this.participant, code, reason, serverState.stopping);
    else if (this.waitingIn) this.waitingIn.meeting.onWaitingClientClosed(this.waitingIn.participantId);
    this.detach();
    this.waitingIn = null;
  }
}

/** The answer to a request the rate limit refused. */
const RATE_LIMITED = new RequestError(TOO_MANY_MEETING_REQUESTS);

/** Known method names only, so a client sending made-up names can't create endless metric series. */
function metricMethod(method: string): string {
  return isMethod(method) ? method : 'unknown';
}
