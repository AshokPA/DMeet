import type { ErrorCode, ProtocolError } from '@dmeet/core/protocol';
import { formatErrorMessage, type ErrorDef, type ErrorParams } from '@dmeet/core/errors';

/** A registry entry the DMeet server may send: its code is a protocol ErrorCode. An API-only entry fails to typecheck here. */
export type WireErrorDef = ErrorDef & { readonly code: ErrorCode };

/**
 * An error that is sent back to the client as `{ ok: false, error: { code, message, errorId, ref, params? } }`.
 * Throw it with a registry entry; put any internal detail (a media server's text) in `cause`, which is
 * only logged.
 */
export class RequestError extends Error {
  readonly params?: ErrorParams;
  override readonly cause?: unknown;

  constructor(
    readonly def: WireErrorDef,
    opts: { params?: ErrorParams; cause?: unknown } = {},
  ) {
    super(formatErrorMessage(def, opts.params));
    this.name = 'RequestError';
    this.params = opts.params;
    this.cause = opts.cause;
  }

  get code(): ErrorCode {
    return this.def.code;
  }

  get errorId(): number {
    return this.def.id;
  }

  /** The error object of the response. `ref` is left out on rate-limit refusals. */
  toWire(ref?: string): ProtocolError {
    return { code: this.code, message: this.message, errorId: this.errorId, ...(ref ? { ref } : {}), ...(this.params ? { params: { ...this.params } } : {}) };
  }
}
