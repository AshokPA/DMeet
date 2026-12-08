/**
 * Applies the migrations in packages/db/drizzle. Run: npm run db:migrate
 * The deploy runs it before restarting the services.
 */
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb } from './index.js';

const folder = fileURLToPath(new URL('../drizzle', import.meta.url));
const { db, client, close } = createDb(undefined, { max: 1 });
try {
  // citext is a trusted extension: the database owner may create it.
  await client`CREATE EXTENSION IF NOT EXISTS citext`;
  await migrate(db, { migrationsFolder: folder });
  console.log('Database is up to date.');
} catch (err) {
  console.error('Migration failed:', err);
  process.exitCode = 1;
} finally {
  await close();
}
