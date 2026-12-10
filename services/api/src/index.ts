import { createDb } from '@dmeet/db';
import { buildApp } from './app.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { startMetricsServer } from './lib/metrics.js';
import { createValkey } from './lib/valkey.js';

const { db, close: closeDb } = createDb(config.databaseUrl);
const valkey = createValkey(logger);
const app = await buildApp({ db, valkey, log: logger });

await app.listen({ port: config.port, host: config.host });
const stopMetrics = startMetricsServer(config.metricsPort, logger);
logger.info(`DMeet API listening on http://localhost:${config.port}/api/v1`);
if (config.registrationMode === 'open') logger.warn('REGISTRATION_MODE=open: anyone can make an account (with a personal workspace only) without an invitation');

async function stop() {
  logger.info('shutting down');
  setTimeout(() => process.exit(0), 3000).unref();
  await app.close();
  stopMetrics();
  await valkey.close();
  await closeDb();
  process.exit(0);
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
