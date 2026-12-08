import { hostname } from 'node:os';
import { z } from 'zod';

/**
 * The worker's settings, read once from the environment and checked at startup: a missing or bad value
 * stops the worker with a message naming the variable (deploy/install.sh writes /etc/dmeet/dmeet.env).
 */
const schema = z.object({
  NODE_ENV: z.string().optional(),
  DATABASE_URL: z.string().url().optional(),
  VALKEY_URL: z.string().url().default('redis://localhost:6379'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent']).default('info'),
  /** Names this worker's in-progress event list, so a restart finishes what it was doing. */
  WORKER_NAME: z
    .string()
    .regex(/^[A-Za-z0-9_.-]{1,64}$/)
    .default(
      hostname()
        .replace(/[^A-Za-z0-9_.-]/g, '-')
        .slice(0, 64) || 'worker',
    ),
  /** Raw meeting events and quality samples are deleted after this many days. */
  RETENTION_RAW_DAYS: z.coerce.number().int().min(1).max(3650).default(30),
  /** Session summaries (sessions, participants, connections, incidents) are deleted after this many days. */
  RETENTION_SESSION_DAYS: z.coerce.number().int().min(1).max(3650).default(365),
  /** Port for /metrics, served on 127.0.0.1 only. 0 turns metrics off. */
  METRICS_PORT: z.coerce.number().int().min(0).max(65535).default(9402),
});

function load() {
  // An empty variable means "not set".
  const parsed = schema.safeParse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== '')));
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`The DMeet worker's settings are not valid:\n${lines}`);
  }
  return parsed.data;
}

const env = load();

export const config = {
  production: env.NODE_ENV === 'production',
  databaseUrl: env.DATABASE_URL,
  valkeyUrl: env.VALKEY_URL,
  logLevel: env.LOG_LEVEL,
  workerName: env.WORKER_NAME,
  retention: { rawDays: env.RETENTION_RAW_DAYS, sessionDays: env.RETENTION_SESSION_DAYS },
  metricsPort: env.METRICS_PORT,
};
