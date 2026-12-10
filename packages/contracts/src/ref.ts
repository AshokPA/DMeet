/** Crockford base32: no I, L, O or U, so a ref read out on the phone can't be misheard. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** What a ref looks like: 10 Crockford base32 characters. */
export const REF_PATTERN = /^[0-9A-HJKMNP-TV-Z]{10}$/;

/**
 * A new error reference, for example `7KQ2M9XD4P`: 10 random Crockford base32 characters (50 bits).
 * The DMeet API uses it as the request id (`x-request-id`), and the DMeet server makes one for each
 * failed WebSocket request; the same string is in the server's log line, so support can find it.
 * Uses globalThis.crypto only, so it runs in Node, browsers and Hermes alike.
 */
export function newRef(): string {
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  let ref = '';
  for (const b of bytes) ref += ALPHABET.charAt(b & 31);
  return ref;
}
