import { createHash, randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import { WebSocket } from 'ws';
import type { EventMessage, EventName, Events, ResponseMessage } from '@dmeet/core/protocol';
import { RequestError } from '../errors.js';
import type { Meeting } from '../meetings/meeting.js';
import type { Participant } from '../meetings/participant.js';
import type { MeetingRegistry } from '../meetings/registry.js';
import { record } from '../valkey.js';
import { handleRequest } from './handlers.js';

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
    const started = Date.now();
    try {
      const result = await handleRequest(this, method, msg.params ?? {});
      this.respond({ type: 'response', id, ok: true, result } as ResponseMessage);
      if (method !== 'trickle') this.log.debug({ method, ms: Date.now() - started }, 'request ok');
    } catch (err) {
      const error =
        err instanceof RequestError
          ? { code: err.code, message: err.message }
          : { code: 'internal-error' as const, message: 'Something went wrong on the server.' };
      if (!(err instanceof RequestError)) this.log.error({ err, method }, 'request failed');
      else this.log.info({ method, code: err.code }, err.message);
      this.respond({ type: 'response', id, ok: false, error });
    }
  }

  private respond(message: ResponseMessage): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  private onClose(code: number, reason: string): void {
    this.log.debug({ code, reason }, 'client disconnected');
    if (this.joinedAs && !serverState.stopping) {
      record({ type: 'connection.closed', sessionId: this.joinedAs.sessionId, code: this.joinedAs.code, participantId: this.joinedAs.participantId, connectionId: this.id, data: { code, reason } });
    }
    if (this.meeting && this.participant) this.meeting.onClientClosed(this.participant, code, reason, serverState.stopping);
    else if (this.waitingIn) this.waitingIn.meeting.onWaitingClientClosed(this.waitingIn.participantId);
    this.detach();
    this.waitingIn = null;
  }
}
