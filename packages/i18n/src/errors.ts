import type { DMeetErrorId, ErrorCategory } from '@dmeet/core/errors';

/**
 * Legacy string codes that have their own message in errors.*: the fallback for servers older than
 * error ids (SDK 0.2.0), which send a `code` but no `errorId`. To be removed one SDK minor version
 * after 0.2.0 (docs/plan.md). scripts/check-keys.mjs fails when a code in API_ERROR_CODES
 * (contracts), ErrorCode (protocol) or DMeetErrorCode (SDK) is missing here or has no message.
 */
const KNOWN = [
  'meeting-locked',
  'meeting-ended',
  'connection-failed',
  'timeout',
  'media-server-error',
  'media-permission-denied',
  'media-device-not-found',
  'forbidden',
  'ticket-required',
  'ticket-invalid',
  'meeting-full',
  // DMeet API
  'sign-in-required',
  'company-only',
  'passcode-required',
  'passcode-wrong',
  'meeting-cancelled',
  'meeting-not-found',
  'service-unavailable',
  'unauthorized',
  'rate-limited',
  'network-error',
  'not-found',
  'invalid-request',
  'conflict',
  'role-in-use',
  'limit-reached',
  'password-wrong',
  'invitation-required',
  'internal-error',
  // DMeet server and SDK
  'not-joined',
  'already-joined',
  'denied',
  'webrtc-not-supported',
  'media-error',
  'invalid-state',
] as const;

type LegacyKey = `errors.${(typeof KNOWN)[number]}`;

/** A translation key for an error: its id, its category, its legacy code, or the generic text. */
export type ErrorMessageKey = `errors.${DMeetErrorId}` | `errors.category.${ErrorCategory}` | LegacyKey | 'errors.generic';

/** What an app needs to show an error: i18next keys in fallback order, the values, and the support reference. */
export interface ErrorDescription {
  /** For `t(keys, params)`: i18next uses the first key that has a text. */
  keys: ErrorMessageKey[];
  params: Record<string, string | number>;
  /** The five-digit error id, when the error has one. */
  errorId?: number;
  /** The server reference (API request id or DMeet server ref), when there is one. */
  ref?: string;
}

const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 10000 && v <= 99999;

/**
 * How to show anything thrown (DMeetError, the api-client's ApiError, or something else): keys in the
 * order id → category → legacy code → generic, so an id from a newer server still gets its
 * category's text, and an older server's code still gets its own.
 */
export function describeError(err: unknown): ErrorDescription {
  const e = (err ?? {}) as { code?: unknown; errorId?: unknown; ref?: unknown; params?: unknown };
  const keys: ErrorMessageKey[] = [];
  const errorId = isId(e.errorId) ? e.errorId : undefined;
  if (errorId !== undefined) {
    // An id this app doesn't know yet has no text: i18next moves on to the category.
    keys.push(`errors.${errorId}` as ErrorMessageKey, `errors.category.${Math.floor(errorId / 1000)}` as ErrorMessageKey);
  }
  if (typeof e.code === 'string' && (KNOWN as readonly string[]).includes(e.code)) keys.push(`errors.${e.code}` as LegacyKey);
  keys.push('errors.generic');
  const params: Record<string, string | number> = {};
  if (e.params && typeof e.params === 'object') {
    for (const [k, v] of Object.entries(e.params as Record<string, unknown>)) if (typeof v === 'string' || typeof v === 'number') params[k] = v;
  }
  return { keys, params, errorId, ref: typeof e.ref === 'string' && e.ref ? e.ref : undefined };
}

/** The translation key for anything thrown. Prefer describeError, which also knows error ids. */
export function errorMessageKey(err: unknown): ErrorMessageKey {
  return describeError({ code: (err as { code?: unknown } | null)?.code }).keys[0] ?? 'errors.generic';
}
