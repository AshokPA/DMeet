import { formatErrorMessage, type DMeetErrorId, type ErrorDef, type ErrorParams } from './error-ids.js';
import type { ErrorCode, ProtocolError } from './protocol.js';

export type DMeetErrorCode =
  | ErrorCode
  /** The server could not be reached, or the connection dropped for good. */
  | 'connection-failed'
  /** The server did not answer in time. */
  | 'timeout'
  /** This environment has no WebRTC (pass `webrtc` options on React Native). */
  | 'webrtc-not-supported'
  /** The user or the OS blocked camera/microphone/screen access. */
  | 'media-permission-denied'
  /** No camera/microphone, or the requested device is missing. */
  | 'media-device-not-found'
  /** Any other failure while capturing media. */
  | 'media-error'
  /** The method can't be called in the current meeting state (e.g. before join). */
  | 'invalid-state';

/** What a server error carries beyond `code` and `message`. */
export interface DMeetErrorDetails {
  errorId?: number;
  ref?: string;
  params?: ErrorParams;
}

export class DMeetError extends Error {
  override readonly name = 'DMeetError';
  /** Five-digit DMeet error id: one exact cause (see `@dmeet/core/errors`). Absent only for errors relayed from an older server. */
  readonly errorId?: DMeetErrorId;
  /** Server reference for support: the same string is in the server's log line. Server errors only. */
  readonly ref?: string;
  /** Values for the id's message placeholders (for example `{ max: 50 }`). */
  readonly params?: ErrorParams;

  constructor(
    readonly code: DMeetErrorCode,
    message: string,
    override readonly cause?: unknown,
    details?: DMeetErrorDetails,
  ) {
    super(message);
    if (details?.errorId !== undefined) this.errorId = details.errorId as DMeetErrorId;
    if (details?.ref !== undefined) this.ref = details.ref;
    if (details?.params !== undefined) this.params = details.params;
  }
}

/** A registry entry the SDK may throw: its legacy code is one of DMeetErrorCode. */
export type SdkErrorDef = ErrorDef & { readonly code: DMeetErrorCode };

/** The one way the SDK makes an error: from a registry entry, so every error has an id. */
export function fail(def: SdkErrorDef, opts: { params?: ErrorParams; cause?: unknown } = {}): DMeetError {
  return new DMeetError(def.code, formatErrorMessage(def, opts.params), opts.cause, { errorId: def.id, params: opts.params });
}

/**
 * Only plain values from a server's `params`: at most 8 keys, strings cut to 200 characters. A bad or
 * proxied response can't hand objects to the app this way.
 */
export function safeParams(raw: unknown): ErrorParams | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string | number> = {};
  let n = 0;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= 8) break;
    if (typeof value === 'string') out[key.slice(0, 64)] = value.slice(0, 200);
    else if (typeof value === 'number' && Number.isFinite(value)) out[key.slice(0, 64)] = value;
    else continue;
    n++;
  }
  return n ? out : undefined;
}

/** A server's error answer as a DMeetError, keeping its id, ref and params (all checked, since they come off the wire). */
export function fromWire(error: ProtocolError): DMeetError {
  const { errorId, ref, params } = error;
  return new DMeetError(error.code, String(error.message ?? ''), undefined, {
    errorId: typeof errorId === 'number' && Number.isInteger(errorId) ? errorId : undefined,
    ref: typeof ref === 'string' ? ref.slice(0, 64) : undefined,
    params: safeParams(params),
  });
}
