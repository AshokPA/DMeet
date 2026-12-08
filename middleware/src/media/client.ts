/**
 * Minimal typed client for the media server's WebSocket API (server-side only).
 * One MediaConnection is shared by the whole DMeet server; each meeting
 * participant gets its own MediaSession so cleanup is one "destroy".
 */
import { EventEmitter } from 'node:events';
import { WebSocket } from 'ws';
import type { Logger } from 'pino';
import { SUBPROTOCOL, TYPE_KEY } from './wire.js';

export interface Jsep {
  type: 'offer' | 'answer';
  sdp: string;
}

/** Plugin response/event payload, e.g. { videoroom: 'joined', id: 123, ... }. */
export type PluginData = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

interface WireMessage {
  [TYPE_KEY]: string;
  transaction?: string;
  session_id?: number;
  sender?: number;
  data?: { id: number };
  plugindata?: { plugin: string; data: PluginData };
  jsep?: Jsep;
  error?: { code: number; reason: string };
  reason?: string;
}

type OutgoingMessage = Record<string, unknown>;

/** Builds an outgoing message of the given type. */
const msgOf = (type: string, fields: OutgoingMessage = {}): OutgoingMessage => ({ [TYPE_KEY]: type, ...fields });
const typeOf = (msg: WireMessage): string => msg[TYPE_KEY];

export class MediaServerError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = 'MediaServerError';
  }
}

interface Pending {
  resolve: (msg: WireMessage) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
  /** keepalive/trickle are answered with just "ack". */
  ackIsFinal: boolean;
}

const KEEPALIVE_MS = 25_000;

export class MediaConnection extends EventEmitter {
  private ws: WebSocket | null = null;
  private readonly pending = new Map<string, Pending>();
  private readonly sessions = new Map<number, MediaSession>();
  private nextTransaction = 0;

  constructor(
    private readonly url: string,
    private readonly log: Logger,
    private readonly timeoutMs = 15_000,
  ) {
    super();
  }

  get isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url, SUBPROTOCOL);
      let opened = false;
      ws.on('open', () => {
        opened = true;
        this.ws = ws;
        resolve();
      });
      ws.on('message', (data) => this.onMessage(data.toString()));
      ws.on('error', (err) => {
        if (!opened) reject(err);
        else this.log.error({ err: err.message }, 'media server socket error');
      });
      ws.on('close', () => {
        if (this.ws === ws) this.ws = null;
        if (!opened) return;
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(new MediaServerError(0, 'Media server connection closed'));
        }
        this.pending.clear();
        for (const session of this.sessions.values()) session._closed();
        this.sessions.clear();
        this.emit('close');
      });
    });
  }

  async createSession(): Promise<MediaSession> {
    const res = await this.send(msgOf('create'));
    const session = new MediaSession(this, res.data!.id);
    this.sessions.set(session.id, session);
    return session;
  }

  /** @internal */
  send(msg: OutgoingMessage, ackIsFinal = false): Promise<WireMessage> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new MediaServerError(0, 'Not connected to the media server'));
    }
    const transaction = `t${++this.nextTransaction}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(transaction);
        reject(new MediaServerError(0, `Media server timeout on "${String(msg[TYPE_KEY])}"`));
      }, this.timeoutMs);
      this.pending.set(transaction, { resolve, reject, timer, ackIsFinal });
      ws.send(JSON.stringify({ ...msg, transaction }));
    });
  }

  /** @internal */
  _forgetSession(id: number): void {
    this.sessions.delete(id);
  }

  private onMessage(text: string): void {
    let msg: WireMessage;
    try {
      msg = JSON.parse(text) as WireMessage;
    } catch {
      return;
    }
    const pending = msg.transaction ? this.pending.get(msg.transaction) : undefined;
    if (pending) {
      if (typeOf(msg) === 'ack' && !pending.ackIsFinal) return; // async plugin request: the real answer follows
      this.pending.delete(msg.transaction!);
      clearTimeout(pending.timer);
      if (typeOf(msg) === 'error') {
        pending.reject(new MediaServerError(msg.error?.code ?? 0, msg.error?.reason ?? 'Media server error'));
      } else pending.resolve(msg);
      return;
    }
    if (msg.session_id) this.sessions.get(msg.session_id)?._onMessage(msg);
  }
}

export class MediaSession extends EventEmitter {
  private readonly handles = new Map<number, MediaHandle>();
  private readonly keepalive: NodeJS.Timeout;
  private destroyed = false;

  constructor(
    private readonly connection: MediaConnection,
    readonly id: number,
  ) {
    super();
    this.keepalive = setInterval(() => {
      this.request(msgOf('keepalive'), true).catch(() => undefined);
    }, KEEPALIVE_MS);
  }

  async attach(plugin: string): Promise<MediaHandle> {
    const res = await this.request(msgOf('attach', { plugin }));
    const handle = new MediaHandle(this, res.data!.id);
    this.handles.set(handle.id, handle);
    return handle;
  }

  /** Destroys the session and all its handles on the media server. Safe to call twice. */
  async destroy(): Promise<void> {
    if (this.destroyed) return;
    this._closed();
    await this.connection.send(msgOf('destroy', { session_id: this.id })).catch(() => undefined);
  }

  /** @internal */
  request(msg: OutgoingMessage, ackIsFinal = false): Promise<WireMessage> {
    return this.connection.send({ ...msg, session_id: this.id }, ackIsFinal);
  }

  /** @internal */
  _onMessage(msg: WireMessage): void {
    if (typeOf(msg) === 'timeout') {
      this._closed();
      return;
    }
    if (msg.sender) this.handles.get(msg.sender)?._onMessage(msg);
  }

  /** @internal Local cleanup when the session is gone. */
  _closed(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    clearInterval(this.keepalive);
    this.connection._forgetSession(this.id);
    this.handles.clear();
    this.emit('destroyed');
  }
}

export interface HandleEvents {
  /** Unsolicited plugin event (not the answer to one of our requests). */
  event: [data: PluginData, jsep: Jsep | undefined];
  webrtcup: [];
  hangup: [reason: string];
  /** The media server saw many lost packets on this handle (uplink = from the client). */
  slowlink: [info: { uplink: boolean; lost: number }];
}

export class MediaHandle extends EventEmitter<HandleEvents> {
  constructor(
    private readonly session: MediaSession,
    readonly id: number,
  ) {
    super();
  }

  /** Send a plugin request. Plugin-level errors are thrown as MediaServerError. */
  async message(body: Record<string, unknown>, jsep?: Jsep): Promise<{ data: PluginData; jsep?: Jsep }> {
    const res = await this.session.request(msgOf('message', { handle_id: this.id, body, ...(jsep ? { jsep } : {}) }));
    const data = res.plugindata?.data ?? {};
    if (data.error_code || data.error) throw new MediaServerError(Number(data.error_code ?? 0), String(data.error));
    return { data, jsep: res.jsep };
  }

  /** Forward an ICE candidate; null = end of candidates. */
  async trickle(candidate: Record<string, unknown> | null): Promise<void> {
    await this.session.request(
      msgOf('trickle', { handle_id: this.id, candidate: candidate ?? { completed: true } }),
      true,
    );
  }

  async detach(): Promise<void> {
    await this.session.request(msgOf('detach', { handle_id: this.id })).catch(() => undefined);
  }

  /** @internal */
  _onMessage(msg: WireMessage): void {
    const type = typeOf(msg);
    if (type === 'event') this.emit('event', msg.plugindata?.data ?? {}, msg.jsep);
    else if (type === 'webrtcup') this.emit('webrtcup');
    else if (type === 'hangup') this.emit('hangup', String(msg.reason ?? ''));
    else if (type === 'slowlink') {
      const info = msg as unknown as { uplink?: boolean; lost?: number };
      this.emit('slowlink', { uplink: !!info.uplink, lost: Number(info.lost ?? 0) });
    }
  }
}
