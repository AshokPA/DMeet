import { Emitter } from './emitter.js';
import { DMeetError } from './errors.js';
import type { Logger } from './logger.js';
import {
  PROTOCOL,
  type EventMessage,
  type Method,
  type RequestMessage,
  type RequestParams,
  type RequestResult,
  type ServerMessage,
} from './protocol.js';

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
        reject(new DMeetError('connection-failed', `Invalid server URL: ${this.url}`, err));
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
        if (!opened) reject(new DMeetError('connection-failed', `Could not connect to ${this.url}`));
      };
      ws.onclose = (ev: CloseEvent) => {
        if (this.ws === ws) this.ws = null;
        this.failPending(new DMeetError('connection-failed', 'Connection to the server closed.'));
        if (!opened) {
          reject(new DMeetError('connection-failed', `Could not connect to ${this.url}`));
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
      return Promise.reject(new DMeetError('connection-failed', 'Not connected to the server.'));
    }
    const id = this.nextId++;
    const message: RequestMessage<M> = { type: 'request', id, method, params };
    return new Promise<RequestResult<M>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new DMeetError('timeout', `The server did not answer "${method}" in time.`));
      }, this.requestTimeoutMs);
      this.pending.set(id, { resolve: resolve as (r: unknown) => void, reject, timer });
      this.log.debug('→', method, params);
      ws.send(JSON.stringify(message));
    });
  }

  close(): void {
    this.intentionalClose = true;
    this.ws?.close(1000, 'client closed');
    this.ws = null;
    this.failPending(new DMeetError('connection-failed', 'Connection closed.'));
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
        pending.reject(new DMeetError(msg.error.code, msg.error.message));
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
