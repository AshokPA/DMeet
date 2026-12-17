import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import type { Logger } from 'pino';
import { API_PREFIX, newRef, type ApiErrorBody } from '@dmeet/contracts';
import * as E from '@dmeet/core/errors';
import { safeError, type Db } from '@dmeet/db';
import { resolveAuth } from './lib/auth.js';
import { ApiError, type ApiErrorDef } from './lib/errors.js';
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
import { passwordResetRoutes } from './routes/password-reset.js';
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
    // The request id is also the error ref people quote to support (x-request-id, `ref` in error bodies).
    genReqId: () => newRef(),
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
    // The plugin throws what this returns; the error handler below sends it (a plain object here became a 500).
    errorResponseBuilder: (_req, context) => Object.assign(new ApiError(E.TOO_MANY_API_REQUESTS, { status: context.statusCode }), { statusCode: context.statusCode }),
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
    req.log.info({ method: req.method, url: loggedPath(req.url), status: reply.statusCode, ms: Math.round(reply.elapsedTime) }, 'request');
  });
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', req.id);
    reply.header('cache-control', 'no-store');
  });

  app.setErrorHandler((err, req, reply) => {
    const error = toApiError(err);
    metrics.errors.inc({ error_id: String(error.errorId) });
    const fields = { errorId: error.errorId, code: error.code, status: error.status };
    // The ref (req.id) is on every log line of this request. Params aren't logged: some hold an email.
    if (error.status >= 500) req.log.error({ ...fields, err: safeError(error.cause ?? err) }, error.def.message);
    else req.log.info({ ...fields, cause: causeText(error.cause) }, error.def.message);
    return reply.code(error.status).send(errorBody(error, req.id));
  });
  app.setNotFoundHandler((req, reply) => {
    const error = new ApiError(E.API_UNKNOWN_ENDPOINT);
    metrics.errors.inc({ error_id: String(error.errorId) });
    return reply.code(404).send(errorBody(error, req.id));
  });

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
      await passwordResetRoutes(api, deps);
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

/**
 * The path as it may be logged: no query, and no invitation token (it works like a password until it
 * is used). Anything else as long as a token is hidden too, also on paths that don't exist.
 */
export function loggedPath(url: string): string {
  return (url.split('?')[0] ?? '').replace(/(\/v1\/invitations\/)[^/]+/i, '$1***').replace(/[^/]{40,}/g, '***');
}

/** The cause of an expected failure for the log: our own note, or an error without the values it may carry. */
function causeText(cause: unknown): string | undefined {
  if (cause === undefined) return undefined;
  if (!(cause instanceof Error)) return String(cause);
  const { type, message } = safeError(cause);
  return `${type}: ${message}`;
}

/** The JSON body of an error answer. */
function errorBody(error: ApiError, ref: string): ApiErrorBody {
  return { error: { code: error.code, message: error.message, errorId: error.errorId, ref, ...(error.params ? { params: error.params } : {}) } };
}

/** Fastify's own refusals (bad JSON, too large…) by their code; the framework's text goes to the log, never to the client. */
const FRAMEWORK_ERRORS: Record<string, ApiErrorDef> = {
  FST_ERR_CTP_INVALID_JSON_BODY: E.API_BODY_NOT_JSON,
  FST_ERR_CTP_EMPTY_JSON_BODY: E.API_BODY_NOT_JSON,
  FST_ERR_CTP_BODY_TOO_LARGE: E.API_BODY_TOO_LARGE,
  FST_ERR_CTP_INVALID_MEDIA_TYPE: E.API_UNSUPPORTED_CONTENT_TYPE,
};

/** Anything thrown in a request as an ApiError: expected ones as they are, the rest by status. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const { statusCode, code } = (err ?? {}) as { statusCode?: number; code?: string };
  if (statusCode === 429) return new ApiError(E.TOO_MANY_API_REQUESTS, { cause: err });
  const known = code ? FRAMEWORK_ERRORS[code] : undefined;
  if (known) return new ApiError(known, { cause: err });
  if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) return new ApiError(E.API_BAD_REQUEST, { cause: err, status: statusCode });
  return new ApiError(E.API_INTERNAL, { cause: err });
}
