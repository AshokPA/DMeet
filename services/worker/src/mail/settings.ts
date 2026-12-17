import { z } from 'zod';

/** A mailbox (or a provider's SMTP server) to send from. Moving to another one changes only these. */
export interface MailSettings {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
  fromName: string;
  replyTo?: string;
  dailyLimit: number;
}

export type MailSetup =
  { state: 'on'; settings: MailSettings } | { state: 'off' | 'log' } | { state: 'misconfigured'; /** The setting's name, never its value. */ setting: string };

export const DEFAULT_DAILY_LIMIT = 400;
/** Only a mail server on this machine (the tests' mail catcher) may be used without encryption or a sign-in. */
export const isLocalHost = (host: string) => /^(localhost|127\.0\.0\.1|::1)$/.test(host);

const schema = z.object({
  SMTP_HOST: z.string().regex(/^[A-Za-z0-9.:-]{1,253}$/),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_USER: z.string().max(320).default(''),
  SMTP_PASSWORD: z
    .string()
    .max(1000)
    .default('')
    // Google shows app passwords in four groups with spaces that aren't part of them.
    .transform((v) => (/^([a-z]{4} ){3}[a-z]{4}$/.test(v) ? v.replaceAll(' ', '') : v)),
  MAIL_FROM: z.string().email().max(254),
  MAIL_FROM_NAME: z
    .string()
    .max(80)
    .regex(/^[^\r\n]*$/)
    .default('DMeet'),
  MAIL_REPLY_TO: z.string().email().max(254).optional(),
  MAIL_DAILY_LIMIT: z.coerce.number().int().min(1).max(1_000_000).default(DEFAULT_DAILY_LIMIT),
});

/**
 * The mail settings (/etc/dmeet/mail.env on a server, services/worker/.env.local on a laptop). A
 * missing or wrong one turns email off and names the setting, but doesn't stop the worker: the same
 * process stores the Insights data.
 */
export function loadMailSettings(env: NodeJS.ProcessEnv, at: { production: boolean; devMachine: boolean; publicWebUrl: string }): MailSetup {
  // An empty variable means "not set".
  const given = Object.fromEntries(Object.keys(schema.shape).flatMap((k) => (env[k] ? [[k, env[k]]] : []))) as Record<string, string>;
  const local = isLocalHost(given.SMTP_HOST ?? '');
  if (!given.SMTP_USER && !given.SMTP_PASSWORD && !local) return { state: at.devMachine ? 'log' : 'off' };
  // The mailbox's own address is the sender unless another is set.
  if (!given.MAIL_FROM && given.SMTP_USER) given.MAIL_FROM = given.SMTP_USER;
  const parsed = schema.safeParse(given);
  if (!parsed.success) return { state: 'misconfigured', setting: String(parsed.error.issues[0]?.path[0] ?? 'SMTP_HOST') };
  const s = parsed.data;
  if (!local && !s.SMTP_USER) return { state: 'misconfigured', setting: 'SMTP_USER' };
  if (!local && !s.SMTP_PASSWORD) return { state: 'misconfigured', setting: 'SMTP_PASSWORD' };
  if (!URL.canParse(at.publicWebUrl) || (at.production && !at.publicWebUrl.startsWith('https://'))) return { state: 'misconfigured', setting: 'PUBLIC_WEB_URL' };
  return {
    state: 'on',
    settings: {
      host: s.SMTP_HOST,
      port: s.SMTP_PORT,
      user: s.SMTP_USER,
      password: s.SMTP_PASSWORD,
      from: s.MAIL_FROM,
      fromName: s.MAIL_FROM_NAME,
      ...(s.MAIL_REPLY_TO ? { replyTo: s.MAIL_REPLY_TO } : {}),
      dailyLimit: s.MAIL_DAILY_LIMIT,
    },
  };
}
