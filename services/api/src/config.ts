import { z } from 'zod';

/**
 * The API's settings, read once from the environment and checked at startup: a missing or bad value
 * stops the API with a message naming the variable (deploy/install.sh writes them to /etc/dmeet/dmeet.env).
 */
const production = process.env.NODE_ENV === 'production';
const publicWebUrl = (process.env.PUBLIC_WEB_URL || 'http://localhost:5173').replace(/\/$/, '');
/** Development defaults for secrets are only allowed on a developer machine. */
const devMachine = !production && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(publicWebUrl);

const secret = (devDefault: string, min = 32) =>
  z
    .string()
    .min(min)
    .optional()
    .transform((v, ctx) => {
      if (v) return v;
      if (devMachine) return devDefault;
      ctx.addIssue({ code: 'custom', message: 'must be set outside a local development machine' });
      return z.NEVER;
    });

const schema = z.object({
  /** Links in emails are built from it, so on a server it must be the real https address, never a fallback. */
  PUBLIC_WEB_URL: z
    .string()
    .url()
    .optional()
    .refine((v) => !production || v?.startsWith('https://'), 'must be set to the https address of the web app'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  API_HOST: z
    .string()
    .min(1)
    .default(production ? '127.0.0.1' : '0.0.0.0'),
  DATABASE_URL: z.string().url().default('postgres://dmeet:dmeet@localhost:5432/dmeet'),
  VALKEY_URL: z.string().url().default('redis://localhost:6379'),
  /** Signs access tokens (HS256). */
  AUTH_JWT_SECRET: secret('dev-only-auth-secret-change-me-0123456789'),
  /** Signs join tickets; the DMeet server checks them with the same secret. */
  JOIN_TICKET_SECRET: secret('dev-only-join-ticket-secret-0123456789'),
  /** 32-byte key (hex) for encrypting meeting passcodes. */
  DATA_ENCRYPTION_KEY: secret('6465762d6f6e6c792d646174612d6b65792d6368616e67652d6d652d30303030', 64).refine((v) => /^[0-9a-f]{64}$/i.test(v), 'must be 64 hex characters'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent']).default('info'),
  /** Port for /metrics, served on 127.0.0.1 only. 0 turns metrics off. */
  METRICS_PORT: z.coerce.number().int().min(0).max(65535).default(9401),
  /**
   * `invite` (default): accounts are made only from an invitation link. `open` (self-hosted installs):
   * anyone can also make an account with just a personal workspace. Companies are made by DMeet staff either way.
   */
  REGISTRATION_MODE: z.enum(['invite', 'open']).default('invite'),
});

function load() {
  // An empty variable means "not set".
  const parsed = schema.safeParse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== '')));
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`The DMeet API's settings are not valid:\n${lines}`);
  }
  return parsed.data;
}

const env = load();

export const config = {
  production,
  port: env.API_PORT,
  host: env.API_HOST,
  databaseUrl: env.DATABASE_URL,
  valkeyUrl: env.VALKEY_URL,
  jwtSecret: env.AUTH_JWT_SECRET,
  joinTicketSecret: env.JOIN_TICKET_SECRET,
  dataKeyHex: env.DATA_ENCRYPTION_KEY,
  /** Where the web app is served: links in invitations. */
  publicWebUrl,
  accessTokenTtlSec: 15 * 60,
  refreshTokenTtlDays: 30,
  /** Every invitation link works for exactly 48 hours after it is sent (a product rule, not a setting). */
  invitationTtlHours: 48,
  registrationMode: env.REGISTRATION_MODE,
  joinTicketTtlSec: 12 * 60 * 60,
  logLevel: env.LOG_LEVEL,
  metricsPort: env.METRICS_PORT,
};
