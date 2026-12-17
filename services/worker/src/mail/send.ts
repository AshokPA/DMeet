import { isPasswordEmail, type EmailJob, type EmailLocale } from '@dmeet/contracts';
import { RESET_LINK_MINUTES, safeError } from '@dmeet/db';
import type { Logger } from 'pino';
import type { Reservation } from './budget.js';
import { classify, refusalCodes } from './classify.js';
import type { ResetLinks } from './password-reset.js';
import { cleanName, formatUtc, renderEmail, roleName, type RenderedEmail } from './render.js';
import type { MailSetup } from './settings.js';
import { PAUSE_MS, type Mailbox } from './status.js';
import type { Mailer } from './transport.js';

/** The parts of a queued job that sending needs. */
export interface QueuedEmail {
  id: string;
  /** When it was queued (ms). */
  timestamp: number;
  data: EmailJob;
}

export type EmailResult = 'sent' | 'printed' | 'off' | 'no_account' | 'expired' | 'address' | 'message';

/** What to do with the job next. */
export type Outcome =
  | { do: 'finish'; result: EmailResult }
  /** Stop the whole queue and put this job back, without using up one of its tries. */
  | { do: 'pause'; ms: number; reason: 'rejected' | 'limited' }
  /** Put only this job off, without using up one of its tries. */
  | { do: 'postpone'; ms: number }
  /** Use one of its tries. `why` is safe to log and to keep with the job. */
  | { do: 'retry'; why: string };

export interface SendDeps {
  setup: MailSetup;
  mailer: Pick<Mailer, 'send'> | null;
  mailbox: Pick<Mailbox, 'works' | 'problem'>;
  budget: { reserve: (id: string, passwordEmail: boolean) => Promise<Reservation> } | null;
  resets: ResetLinks;
  publicWebUrl: string;
  log: Logger;
}

interface Composed {
  message: RenderedEmail;
  link: string;
  /** The same for every try of a job with the same link, so an email accepted twice shows once. */
  messageId: string;
}

/** How long an email that isn't about a password waits when only the password share of the day is left. */
const OVER_SHARE_MS = 60 * 60_000;

/** The message of a job. `userId`: whose password a reset email is for. */
async function compose({ id, timestamp, data }: QueuedEmail, locale: EmailLocale, deps: SendDeps, userId: string | null): Promise<Composed> {
  const messageId = `${data.template}.${id}.${timestamp}`;
  switch (data.template) {
    case 'password-reset': {
      if (!userId) throw new Error('a reset email needs an account');
      const link = await deps.resets.create(userId);
      // Every try has its own link, so its own id: mail apps may hide a second email with the same one.
      return { link, messageId: `${messageId}.${Date.now()}`, message: renderEmail({ message: data.template, locale, link, params: { minutes: String(RESET_LINK_MINUTES) } }) };
    }
    case 'password-changed': {
      const link = `${deps.publicWebUrl}/forgot-password`;
      return { link, messageId, message: renderEmail({ message: data.template, locale, link, params: { at: formatUtc(data.params.at, locale) } }) };
    }
    case 'invitation':
    case 'owner-invitation': {
      const { link, orgName, inviterName, role } = data.params;
      const params = {
        org: cleanName(orgName),
        inviter: cleanName(inviterName),
        role: roleName(role, locale),
        // Invitations queued by an older release don't say when they end: 48 hours after they were sent.
        until: formatUtc(data.expiresAt ?? new Date(timestamp + 48 * 60 * 60_000).toISOString(), locale),
      };
      return { link, messageId, message: renderEmail({ message: data.template, locale, link, params }) };
    }
  }
}

/** Sends one queued email, or says what to do with it instead. Never logs its address or link, except on a developer machine. */
export async function sendEmail(job: QueuedEmail, deps: SendDeps): Promise<Outcome> {
  const { data } = job;
  const { setup, mailer, mailbox, budget } = deps;
  if (data.expiresAt && Date.parse(data.expiresAt) <= Date.now()) return { do: 'finish', result: 'expired' };
  if (setup.state === 'off' || setup.state === 'misconfigured') return { do: 'finish', result: 'off' };
  const locale = data.locale ?? 'en';
  const account = data.template === 'password-reset' ? await deps.resets.account(data.to) : null;
  if (data.template === 'password-reset' && !account) return { do: 'finish', result: 'no_account' };
  const userId = account?.userId ?? null;

  if (!mailer || !budget) {
    const { link, message } = await compose(job, locale, deps, userId);
    deps.log.info({ to: data.to, subject: message.subject, link }, 'email printed, not sent (no mailbox on this developer machine)');
    return { do: 'finish', result: 'printed' };
  }

  const place = await budget.reserve(job.id, isPasswordEmail(data.template));
  if (!place.ok) {
    if (!place.full) return { do: 'postpone', ms: OVER_SHARE_MS };
    await mailbox.problem('limited');
    return { do: 'pause', ms: PAUSE_MS.limited, reason: 'limited' };
  }
  try {
    const { message, messageId } = await compose(job, locale, deps, userId);
    await mailer.send({ ...message, to: data.to, messageId });
  } catch (err) {
    await place.release();
    return refused(err, deps);
  }
  // It went out: a failure from here on must not send it again.
  await mailbox.works().catch((err: Error) => deps.log.warn({ err: err.message }, 'could not update the email status'));
  return { do: 'finish', result: 'sent' };
}

async function refused(err: unknown, { mailbox, log }: SendDeps): Promise<Outcome> {
  const refusal = classify(err);
  const codes = refusalCodes(err);
  log.warn({ refusal, ...codes }, 'an email was refused');
  switch (refusal) {
    case 'rejected':
    case 'limited':
      await mailbox.problem(refusal);
      return { do: 'pause', ms: PAUSE_MS[refusal], reason: refusal };
    case 'address':
    case 'message':
      return { do: 'finish', result: refusal };
    case 'unreachable':
      await mailbox.problem('unreachable');
      return { do: 'retry', why: `unreachable ${codes.code ?? ''}`.trim() };
    default:
      // Without an SMTP code it isn't from the mail server at all (a bug, the database).
      return { do: 'retry', why: codes.smtp ? `temporary ${codes.smtp}` : safeError(err).message.slice(0, 300) };
  }
}
