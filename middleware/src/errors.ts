import type { ErrorCode } from '@dmeet/core/protocol';

/** An error that is sent back to the client as { ok: false, error: { code, message } }. */
export class RequestError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'RequestError';
  }
}
