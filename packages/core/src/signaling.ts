import { Emitter } from './emitter.js';
import { CLOSED_BY_APP, CONNECTION_CLOSED, NOT_CONNECTED, SERVER_TIMEOUT, SERVER_UNREACHABLE, SERVER_URL_INVALID } from './error-ids.js';
import { fail, fromWire, type DMeetError } from './errors.js';
import type { Logger } from './logger.js';
import { PROTOCOL, type EventMessage, type Method, type RequestMessage, type RequestParams, type RequestResult, type ServerMessage } from './protocol.js';

interface SignalingEvents {
  event: EventMessage;
  /** The socket closed. `intentional` is true when close() was called. */
  close: { code: number; reason: string; intentional: boolean };
}

interface Pending {
  resolve: (result: unknown) => void;
  reject: (err: DMeetError) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** One WebSocket to the DMeet server: request/response plus pushed events. */
export class SignalingClient extends Emitter<SignalingEvents> {
  private ws: WebSocket | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private intentionalClose = false;

  constructor(
    private readonly url: string,
    private readonly WebSocketImpl: typeof WebSocket,
    private readonly requestTimeoutMs: number,
    private readonly log: Logger,
  ) {
    super();
  }

  get isOpen(): boolean {
    return this.ws?.readyState === 1;
  }

  connect(): Promise<void> {
    this.intentionalClose = false;
    return new Promise((resolve, reject) => {
      let opened = false;
      let ws: WebSocket;
      try {
        ws = new this.WebSocketImpl(this.url, PROTOCOL);
      } catch (err) {
        reject(fail(SERVER_URL_INVALID, { cause: { url: this.url, error: err } }));
        return;
      }
      this.ws = ws;
      ws.onopen = () => {
        opened = true;
        this.log.debug('signaling connected', this.url);
        resolve();
      };
      ws.onmessage = (ev: MessageEvent) => this.onMessage(String(ev.data));
      ws.onerror = () => {
        if (!opened) reject(fail(SERVER_UNREACHABLE, { cause: { url: this.url } }));
      };
      ws.onclose = (ev: CloseEvent) => {
        if (this.ws === ws) this.ws = null;
        this.failPending(fail(CONNECTION_CLOSED));
        if (!opened) {
          reject(fail(SERVER_UNREACHABLE, { cause: { url: this.url } }));
          return;
        }
        this.log.debug('signaling closed', ev.code, ev.reason);
        this.emit('close', { code: ev.code, reason: ev.reason, intentional: this.intentionalClose });
      };
    });
  }

  request<M extends Method>(method: M, params: RequestParams<M>): Promise<RequestResult<M>> {
    const ws = this.ws;
    if (!ws || ws.readyState !== 1) {
      return Promise.reject(fail(NOT_CONNECTED));
    }
    const id = this.nextId++;
    const message: RequestMessage<M> = { type: 'request', id, method, params };
    return new Promise<RequestResult<M>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.log.debug('no answer in time', method);
        reject(fail(SERVER_TIMEOUT, { cause: { method } }));
      }, this.requestTimeoutMs);
      this.pending.set(id, { resolve: resolve as (r: unknown) => void, reject, timer });
      this.log.debug('→', method, params);
      ws.send(JSON.stringify(message));
    });
  }

  close(): void {
    this.intentionalClose = true;
    const ws = this.ws;
    this.ws = null;
    // Before the socket's own close handler, which some platforms run at once: these requests were closed by the app.
    this.failPending(fail(CLOSED_BY_APP));
    ws?.close(1000, 'client closed');
  }

  private onMessage(text: string): void {
    let msg: ServerMessage;
    try {
      msg = JSON.parse(text) as ServerMessage;
    } catch {
      this.log.warn('ignoring a message that is not JSON');
      return;
    }
    if (msg.type === 'response') {
      const pending = this.pending.get(msg.id);
      if (!pending) return;
      this.pending.delete(msg.id);
      clearTimeout(pending.timer);
      if (msg.ok) {
        pending.resolve(msg.result);
      } else {
        this.log.debug('← error', msg.error);
        pending.reject(fromWire(msg.error));
      }
    } else if (msg.type === 'event') {
      this.log.debug('← event', msg.event, msg.data);
      this.emit('event', msg);
    }
  }

  private failPending(err: DMeetError): void {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
  }
}
