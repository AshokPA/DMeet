/** SDK, DMeet server and DMeet API error codes that have their own message in errors.*. */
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
  'unauthorized',
  'rate-limited',
  'network-error',
  'not-found',
  'invalid-request',
] as const;

export type ErrorMessageKey = `errors.${(typeof KNOWN)[number]}` | 'errors.generic';

/** The translation key for anything thrown (a DMeetError has a `code`). */
export function errorMessageKey(err: unknown): ErrorMessageKey {
  const code = (err as { code?: string } | null)?.code;
  return code && (KNOWN as readonly string[]).includes(code) ? (`errors.${code}` as ErrorMessageKey) : 'errors.generic';
}
