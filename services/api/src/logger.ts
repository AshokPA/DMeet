import { pino } from 'pino';
import { safeError } from '@dmeet/db';
import { config } from './config.js';

export const logger = pino({
  level: config.logLevel,
  base: { service: 'api' },
  // A failed query's error carries its values (password hashes, emails): never log those.
  serializers: { err: (err: unknown) => (err instanceof Error ? safeError(err) : err) },
  redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
  ...(config.production ? {} : { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname,service' } } }),
});
