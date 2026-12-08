import type { ErrorCode } from './protocol.js';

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

export class DMeetError extends Error {
  override readonly name = 'DMeetError';

  constructor(
    readonly code: DMeetErrorCode,
    message: string,
    override readonly cause?: unknown,
  ) {
    super(message);
  }
}

/** Turns a getUserMedia / getDisplayMedia failure into a DMeetError. */
export function mediaError(err: unknown, what: string): DMeetError {
  const name = (err as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return new DMeetError('media-permission-denied', `Permission to use the ${what} was denied.`, err);
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') {
    return new DMeetError('media-device-not-found', `No ${what} was found.`, err);
  }
  return new DMeetError('media-error', `Could not start the ${what}: ${(err as Error)?.message ?? err}`, err);
}
