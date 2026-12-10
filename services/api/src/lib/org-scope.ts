import type { FastifyRequest } from 'fastify';
import type { Permission } from '@dmeet/contracts';
import { requireCompany, requireOrg, type OrgAuth } from './auth.js';
import { SWITCH_COMPANY_FIRST } from '@dmeet/core/errors';
import { ApiError } from './errors.js';

export type OrgParams = { Params: { orgId: string } };

/** `/orgs/:orgId/...` routes act on the active company (switch first with POST /session/org). */
export function activeOrg(req: FastifyRequest<OrgParams>, permission?: Permission): OrgAuth {
  const auth = requireOrg(req, permission);
  if (req.params.orgId !== auth.orgId) throw new ApiError(SWITCH_COMPANY_FIRST);
  return auth;
}

/** Like `activeOrg`, and refuses a personal workspace: roles, people, domains and join requests are company things. */
export function activeCompany(req: FastifyRequest<OrgParams>, permission?: Permission): OrgAuth {
  const auth = requireCompany(req, permission);
  if (req.params.orgId !== auth.orgId) throw new ApiError(SWITCH_COMPANY_FIRST);
  return auth;
}

/** A rate limit per signed-in person (per address for anyone else). Runs after sign-in is resolved. */
export function perUserLimit(max: number, timeWindow: string) {
  return {
    rateLimit: {
      hook: 'preHandler' as const,
      max,
      timeWindow,
      keyGenerator: (req: FastifyRequest) => (req.auth ? `user:${req.auth.user.id}` : `ip:${req.ip}`),
    },
  };
}

/** The PostgreSQL error code of a failed query (drizzle wraps the driver's error in `cause`). */
export function pgCode(err: unknown): string | undefined {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = e?.code ?? e?.cause?.code;
  return typeof code === 'string' ? code : undefined;
}
export const UNIQUE_VIOLATION = '23505';
export const FOREIGN_KEY_VIOLATION = '23503';
