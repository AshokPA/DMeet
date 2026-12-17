/** What a failed send means for this email and for the rest of the queue. */
export type Refusal =
  /** The mailbox's daily limit: the whole queue pauses for an hour. */
  | 'limited'
  /** The sign-in or the sender is refused, so every email would be: the whole queue pauses for 15 minutes. */
  | 'rejected'
  /** No (encrypted) connection to the mail server: retried. */
  | 'unreachable'
  /** A temporary refusal (4xx): retried. */
  | 'temporary'
  /** This address is refused: not retried. */
  | 'address'
  /** This message is refused: not retried. */
  | 'message';

/**
 * A used-up sending limit. It looks like a permanent refusal, so it must be recognised first. Gmail
 * answers "550 5.4.5 Daily user sending limit exceeded" (Google's "Gmail SMTP errors and codes",
 * support.google.com/a/answer/3726730, read 2026-12-17). Providers use other numbers, so their words
 * count too. "Over quota" alone isn't one: that is the recipient's full mailbox.
 */
const LIMIT = /\b5\.4\.5\b|\bdaily\b[^.]{0,60}\b(limit|quota)\b|\b(sending|send|message|email|relay) (rate )?(limit|quota)\b[^.]{0,30}\b(exceeded|reached)\b|\bmaximum credits\b/i;
/** Failures without an answer from the mail server. */
const NO_CONNECTION = new Set(['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ETLS', 'EPROXY', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND']);

interface SmtpError {
  code?: unknown;
  responseCode?: unknown;
  response?: unknown;
  command?: unknown;
  message?: unknown;
}

export function classify(err: unknown): Refusal {
  const e = (err ?? {}) as SmtpError;
  const status = typeof e.responseCode === 'number' ? e.responseCode : 0;
  const command = typeof e.command === 'string' ? e.command : '';
  if (status && LIMIT.test(typeof e.response === 'string' ? e.response : '')) return 'limited';
  // No encryption: Nodemailer reports the server's answer to STARTTLS as a 5xx, but the message itself wasn't refused.
  if (e.code === 'ETLS') return 'unreachable';
  // 454 "temporary authentication failure" passes by itself; a wrong or revoked password doesn't.
  if (status >= 400 && status < 500) return 'temporary';
  if (e.code === 'EAUTH' || e.code === 'ENOAUTH' || command.startsWith('AUTH') || [530, 534, 535, 538].includes(status)) return 'rejected';
  if (!status && typeof e.code === 'string' && NO_CONNECTION.has(e.code)) return 'unreachable';
  if (status >= 500) {
    // Refused before any recipient was named: the sender (an address or domain the server won't send for).
    if (command === 'MAIL FROM') return 'rejected';
    return command === 'RCPT TO' ? 'address' : 'message';
  }
  // No answer and no connection problem: an address Nodemailer won't put in an envelope.
  if (e.code === 'EENVELOPE') return 'address';
  return 'temporary';
}

/** For the log: the server's codes, without its text (which can repeat the address). */
export function refusalCodes(err: unknown): { code?: string; smtp?: string } {
  const e = (err ?? {}) as SmtpError;
  const enhanced = typeof e.response === 'string' ? /^\d{3}[ -](\d\.\d{1,3}\.\d{1,3})/.exec(e.response)?.[1] : undefined;
  return {
    ...(typeof e.code === 'string' ? { code: e.code } : {}),
    ...(typeof e.responseCode === 'number' ? { smtp: [e.responseCode, enhanced].filter(Boolean).join(' ') } : {}),
  };
}
