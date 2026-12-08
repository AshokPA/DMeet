import { pino } from 'pino';
import { config } from './config.js';

export const logger = pino({
  level: config.logLevel,
  transport: config.prettyLogs
    ? {
        target: 'pino-pretty',
        options: {
          translateTime: 'HH:MM:ss.l',
          ignore: 'pid,hostname,conn',
          messageFormat: '{if conn}[{conn}] {end}{msg}',
        },
      }
    : undefined,
});
