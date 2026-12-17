import { z } from 'zod';

/** Email: what the API asks the worker to send (queue "email"), and what the worker says about the mailbox. */

/** The languages emails are written in. */
export const emailLocale = z.enum(['en', 'ar']);
export type EmailLocale = z.infer<typeof emailLocale>;

/**
 * One email to send. `expiresAt` (ISO): after it the email is dropped, not sent late. `locale`
 * defaults to English. Jobs from an older release may lack both.
 */
export type EmailJob = { locale?: EmailLocale; expiresAt?: string } &
  /** No link and no account: the worker looks the account up and makes the link, so the API's answer gives nothing away. */
  (
    | { template: 'password-reset'; to: string }
    | { template: 'password-changed'; to: string; params: { /** ISO */ at: string } }
    | { template: 'invitation' | 'owner-invitation'; to: string; params: { link: string; orgName: string; inviterName: string; role?: string } }
  );
export type EmailTemplate = EmailJob['template'];

export const EMAIL_QUEUE = 'email';

/** 1 goes first: someone locked out must not wait behind a company's invitations. */
export const EMAIL_PRIORITY: Record<EmailTemplate, number> = { 'password-reset': 1, 'password-changed': 1, invitation: 5, 'owner-invitation': 5 };
/** Emails that may use the mailbox's whole daily limit; the rest stop at 75% of it. */
export const isPasswordEmail = (template: EmailTemplate): boolean => EMAIL_PRIORITY[template] === 1;

/** Temporary failures are retried after 30 s, doubling: about 4 hours in all. */
export const EMAIL_ATTEMPTS = 10;
export const EMAIL_RETRY_MS = 30_000;

/**
 * Whether email can be sent:
 * - `ready`: the mailbox accepted the sign-in;
 * - `log`: a developer machine without a mailbox (emails are printed in the worker's log);
 * - `off`: no mailbox is set up;
 * - `misconfigured`: a mail setting is missing or wrong;
 * - `rejected`: the mailbox refused the sign-in or the sender;
 * - `limited`: the mailbox's daily limit is used up;
 * - `unreachable`: the mail server doesn't answer.
 */
export type MailState = 'ready' | 'log' | 'off' | 'misconfigured' | 'rejected' | 'limited' | 'unreachable';

/** What the worker writes to Valkey every minute (it expires after 3: a stopped worker means "not available"). */
export interface MailStatus {
  state: MailState;
  /** ISO: since when. */
  since: string;
  /** ISO: when the worker tries the mailbox again (only while something is wrong). */
  retryAt?: string;
  sentLast24h: number;
  dailyLimit: number;
  /** Emails waiting to be sent. */
  waiting: number;
}
export const MAIL_STATUS_KEY = 'dmeet:mail:status';
export const MAIL_STATUS_TTL_SEC = 180;

/** Can an email queued now be expected to go out? */
export const mailWorks = (state: MailState | 'stopped' | undefined): boolean => state === 'ready' || state === 'log';

/** `GET /platform/email-status`. `stopped`: the worker hasn't reported for 3 minutes. */
export interface EmailStatusDto {
  state: MailState | 'stopped';
  since: string | null;
  sentLast24h: number;
  dailyLimit: number;
  waiting: number;
}
