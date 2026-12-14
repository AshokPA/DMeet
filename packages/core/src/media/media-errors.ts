import * as E from '../error-ids.js';
import { DMeetError, fail, type SdkErrorDef } from '../errors.js';

/** The device a capture error is about. */
export type MediaDevice = 'camera' | 'microphone' | 'screen';

/** Causes, in the order of the tables below. */
const enum Cause {
  Blocked,
  System,
  Dismissed,
  Security,
  InUse,
  NotFound,
  SelectedMissing,
  Settings,
  Aborted,
  Failed,
}

const CAMERA = [
  E.CAMERA_BLOCKED_BY_BROWSER,
  E.CAMERA_BLOCKED_BY_SYSTEM,
  E.CAMERA_PROMPT_DISMISSED,
  E.CAMERA_NOT_ALLOWED_HERE,
  E.CAMERA_IN_USE,
  E.CAMERA_NOT_FOUND,
  E.CAMERA_SELECTED_MISSING,
  E.CAMERA_SETTINGS_UNSUPPORTED,
  E.CAMERA_START_ABORTED,
  E.CAMERA_FAILED,
] as const satisfies readonly SdkErrorDef[];

const MICROPHONE = [
  E.MICROPHONE_BLOCKED_BY_BROWSER,
  E.MICROPHONE_BLOCKED_BY_SYSTEM,
  E.MICROPHONE_PROMPT_DISMISSED,
  E.MICROPHONE_NOT_ALLOWED_HERE,
  E.MICROPHONE_IN_USE,
  E.MICROPHONE_NOT_FOUND,
  E.MICROPHONE_SELECTED_MISSING,
  E.MICROPHONE_SETTINGS_UNSUPPORTED,
  E.MICROPHONE_START_ABORTED,
  E.MICROPHONE_FAILED,
] as const satisfies readonly SdkErrorDef[];

/** The screen picker has fewer causes: closing it is a cancel, and there is no device to miss. */
function screenError(cause: Cause): SdkErrorDef {
  if (cause === Cause.Blocked || cause === Cause.Dismissed) return E.SCREEN_SHARE_CANCELLED;
  if (cause === Cause.System) return E.SCREEN_SHARE_BLOCKED_BY_SYSTEM;
  if (cause === Cause.Security) return E.SCREEN_SHARE_NOT_ALLOWED_HERE;
  if (cause === Cause.InUse) return E.SCREEN_SHARE_UNREADABLE;
  return E.SCREEN_SHARE_FAILED;
}

/** Reads only `name`, `message` and `constraint`, so it works on browser DOMExceptions and react-native-webrtc errors alike. */
function causeOf(err: unknown): Cause {
  const e = (err ?? {}) as { name?: unknown; message?: unknown; constraint?: unknown };
  const name = typeof e.name === 'string' ? e.name : '';
  const message = typeof e.message === 'string' ? e.message : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      if (/system/i.test(message)) return Cause.System;
      if (/dismiss/i.test(message)) return Cause.Dismissed;
      return Cause.Blocked;
    case 'SecurityError':
      return Cause.Security;
    case 'NotReadableError':
    case 'TrackStartError':
      return Cause.InUse;
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return Cause.NotFound;
    case 'OverconstrainedError':
      return e.constraint === 'deviceId' ? Cause.SelectedMissing : Cause.Settings;
    case 'AbortError':
      return Cause.Aborted;
    default:
      return Cause.Failed;
  }
}

/**
 * Turns a getUserMedia / getDisplayMedia failure into a DMeetError with its exact id (30xxx). The
 * browser's error is kept as `cause`; its text never goes into the message. Use it for your own
 * previews too, so they show the same causes as the meeting. A DMeetError is returned as it is.
 */
export function toMediaError(err: unknown, device: MediaDevice): DMeetError {
  if (err instanceof DMeetError) return err;
  const cause = causeOf(err);
  return fail(device === 'screen' ? screenError(cause) : (device === 'camera' ? CAMERA : MICROPHONE)[cause], { cause: err });
}

/** Which device an id is about, from its block (300 camera, 301 microphone, 302 screen, 304 camera background effects). */
export function deviceOfErrorId(errorId: number | undefined): MediaDevice | null {
  const block = errorId === undefined ? -1 : Math.floor(errorId / 100);
  return block === 300 || block === 304 ? 'camera' : block === 301 ? 'microphone' : block === 302 ? 'screen' : null;
}
