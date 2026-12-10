import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import type { Logger } from 'pino';
import { API_PREFIX, type ApiErrorBody } from '@dmeet/contracts';
import type { Db } from '@dmeet/db';
import { resolveAuth } from './lib/auth.js';
import { ApiError } from './lib/errors.js';
import { metrics } from './lib/metrics.js';
import type { Valkey } from './lib/valkey.js';
import { authRoutes } from './routes/auth.js';
import { insightsRoutes } from './routes/insights.js';
import { invitationRoutes } from './routes/invitations.js';
import { meetingRoutes } from './routes/meetings.js';
import { memberRoutes } from './routes/members.js';
import { meRoutes } from './routes/me.js';
import { orgRoutes } from './routes/orgs.js';
import { personalRoomRoutes } from './routes/personal-room.js';
import { platformRoutes } from './routes/platform.js';
import { roleRoutes } from './routes/roles.js';

export interface Deps {
  db: Db;
  valkey: Valkey;
  log: Logger;
}

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const app = Fastify({
    loggerInstance: deps.log as FastifyBaseLogger,
    // Only a proxy on this machine (Caddy in production, Vite in development) may say who the client is.
    // Anyone else reaching the API directly can't pick their own IP with X-Forwarded-For (that would
    // dodge the per-IP rate limits).
    trustProxy: '127.0.0.1,::1',
    bodyLimit: 256 * 1024,
    genReqId: () => crypto.randomUUID(),
    disableRequestLogging: true,
  });

  await app.register(cookie);
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
    // Counted in Valkey, so the limits hold across several API instances; if Valkey is down, requests
    // go through rather than blocking sign-in.
    redis: deps.valkey.redis,
    skipOnError: true,
    // The plugin throws what this returns: an error with its status, which the error handler below
    // turns into the `rate-limited` body (a plain object here became a 500).
    errorResponseBuilder: (_req, context) => Object.assign(new Error('Too many requests. Wait a minute and try again.'), { statusCode: context.statusCode }),
  });

  app.decorateRequest('auth', null);
  app.addHook('preHandler', async (req) => {
    req.auth = await resolveAuth(deps.db, req);
  });
  app.addHook('onResponse', async (req, reply) => {
    // The route pattern (/meetings/:id), not the URL: keeps the number of metric series small.
    const route = req.routeOptions.url ?? 'unknown';
    metrics.requests.inc({ method: req.method, route, status: String(reply.statusCode) });
    metrics.requestSeconds.observe({ method: req.method, route }, reply.elapsedTime / 1000);
    req.log.info({ method: req.method, url: req.url.split('?')[0], status: reply.statusCode, ms: Math.round(reply.elapsedTime) }, 'request');
  });
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', req.id);
    reply.header('cache-control', 'no-store');
  });

  app.setErrorHandler((err, req, reply) => {
    const code =
      err instanceof ApiError
        ? err.code
        : (err as { statusCode?: number }).statusCode === 429
          ? 'rate-limited'
          : ((err as { statusCode?: number }).statusCode ?? 500) < 500
            ? 'invalid-request'
            : 'internal-error';
    metrics.errors.inc({ code });
    if (err instanceof ApiError) return reply.code(err.status).send({ error: { code: err.code, message: err.message } } satisfies ApiErrorBody);
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status === 429) return reply.code(429).send({ error: { code: 'rate-limited', message: 'Too many requests. Wait a minute and try again.' } });
    if (status < 500) return reply.code(status).send({ error: { code: 'invalid-request', message: (err as Error).message } } satisfies ApiErrorBody);
    req.log.error({ err }, 'request failed');
    return reply.code(500).send({ error: { code: 'internal-error', message: 'Something went wrong on the server.' } } satisfies ApiErrorBody);
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: { code: 'not-found', message: 'No such endpoint.' } } satisfies ApiErrorBody));

  await app.register(
    async (api) => {
      api.get('/health', async (_req, reply) => {
        const [db, valkey] = await Promise.all([
          deps.db.execute(sql`select 1`).then(
            () => true,
            () => false,
          ),
          deps.valkey.redis.ping().then(
            (r) => r === 'PONG',
            () => false,
          ),
        ]);
        return reply.code(db ? 200 : 503).send({ status: db && valkey ? 'ok' : 'degraded', database: db, valkey });
      });
      await authRoutes(api, deps);
      await meRoutes(api, deps);
      await orgRoutes(api, deps);
      await memberRoutes(api, deps);
      await roleRoutes(api, deps);
      await invitationRoutes(api, deps);
      await platformRoutes(api, deps);
      await meetingRoutes(api, deps);
      await personalRoomRoutes(api, deps);
      await insightsRoutes(api, deps);
    },
    { prefix: API_PREFIX },
  );
  return app;
}
