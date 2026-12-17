import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

export * as schema from './schema.js';
export * from './schema.js';
export { createResetToken, deleteResetToken, findResetToken, RESET_LINK_MINUTES, resetLink, resettableAccount, takeResetToken } from './tokens.js';
export { safeError, type SafeError } from './safe-error.js';

export type Db = PostgresJsDatabase<typeof schema>;

/** Local development database (setup/install-data.sh). Production sets DATABASE_URL. */
export const DEFAULT_DATABASE_URL = 'postgres://dmeet:dmeet@localhost:5432/dmeet';

export interface DbHandle {
  db: Db;
  /** The underlying postgres.js client, for raw SQL and shutdown. */
  client: postgres.Sql;
  close: () => Promise<void>;
}

export function createDb(url = process.env.DATABASE_URL || DEFAULT_DATABASE_URL, options: { max?: number } = {}): DbHandle {
  const client = postgres(url, { max: options.max ?? 10, onnotice: () => undefined });
  const db = drizzle(client, { schema });
  return { db, client, close: () => client.end({ timeout: 5 }) };
}
