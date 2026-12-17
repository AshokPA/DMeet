import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { jwtVerify, SignJWT } from 'jose';
import { permissionsFor, type Permission, type PlatformRole, type RoleRefDto } from '@dmeet/contracts';
import { authSessions, orgMembers, orgRoles, organizations, users, type Db } from '@dmeet/db';
import type { Tx } from './personal-workspace.js';
import { config } from '../config.js';
import { hashIp, randomToken, sha256 } from './crypto.js';
import * as E from '@dmeet/core/errors';
import { ApiError } from './errors.js';

export const REFRESH_COOKIE = 'dmeet_rt';
const REFRESH_PATH = '/api/v1/auth';
const jwtKey = new TextEncoder().encode(config.jwtSecret);

export type UserRow = typeof users.$inferSelect;
export type MemberRow = typeof orgMembers.$inferSelect;

export interface AuthContext {
  user: UserRow;
  sessionId: string;
  orgId: string | null;
  orgType: 'personal' | 'company' | null;
  member: MemberRow | null;
  /** The member's role in the active org (null in a personal workspace). */
  roleRef: RoleRefDto | null;
  /** Holds the active org's owner seat (Super admin, or the personal workspace's person). */
  isOwner: boolean;
  platformRole: PlatformRole;
  permissions: Permission[];
}

/** The active membership with its role and company in one query (org_members_org_user_uq + two primary keys). */
export async function loadMembership(db: Db, orgId: string, userId: string) {
  const [row] = await db
    .select({ member: orgMembers, role: orgRoles, orgType: organizations.type, ownerUserId: organizations.ownerUserId })
    .from(orgMembers)
    .innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .leftJoin(orgRoles, eq(orgRoles.id, orgMembers.roleId))
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId), eq(orgMembers.status, 'active')));
  if (!row) return null;
  const isOwner = row.ownerUserId === userId;
  const roleRef: RoleRefDto | null = row.role ? { id: row.role.id, key: row.role.key, name: row.role.name } : null;
  return { member: row.member, orgType: row.orgType as 'personal' | 'company', isOwner, roleRef, rolePermissions: row.role?.permissions ?? [] };
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}

export async function signAccessToken(userId: string, sessionId: string, orgId: string | null) {
  const expiresAt = Date.now() + config.accessTokenTtlSec * 1000;
  const token = await new SignJWT({ sid: sessionId, org: orgId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer('dmeet-api')
    .setAudience('dmeet')
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt / 1000))
    .sign(jwtKey);
  return { accessToken: token, expiresAt };
}

/** Starts a signed-in device session; returns the refresh token for the cookie. */
export async function createSession(db: Db | Tx, req: FastifyRequest, userId: string, orgId: string | null) {
  const secret = randomToken();
  const [row] = await db
    .insert(authSessions)
    .values({
      userId,
      activeOrgId: orgId,
      refreshTokenHash: sha256(secret),
      platform: 'web',
      userAgent: req.headers['user-agent']?.slice(0, 400) ?? null,
      ipHash: hashIp(req.ip),
      expiresAt: new Date(Date.now() + config.refreshTokenTtlDays * 86_400_000),
    })
    .returning({ id: authSessions.id });
  return { sessionId: row!.id, refreshToken: `${row!.id}.${secret}` };
}

export function setRefreshCookie(reply: FastifyReply, refreshToken: string) {
  reply.setCookie(REFRESH_COOKIE, refreshToken, {
    path: REFRESH_PATH,
    httpOnly: true,
    sameSite: 'lax',
    secure: config.production,
    maxAge: config.refreshTokenTtlDays * 86_400,
  });
}

export function clearRefreshCookie(reply: FastifyReply) {
  reply.clearCookie(REFRESH_COOKIE, { path: REFRESH_PATH });
}

/**
 * Rotates the refresh token. Presenting the previous token again (after a short grace for two tabs
 * refreshing at once) means it was stolen: the whole session is revoked.
 */
export async function rotateRefreshToken(db: Db, raw: string | undefined) {
  const [sessionId, secret] = (raw ?? '').split('.');
  if (!sessionId || !secret || !/^[0-9a-f-]{36}$/.test(sessionId)) throw new ApiError(E.SIGN_IN_REQUIRED);
  const session = await db.query.authSessions.findFirst({ where: eq(authSessions.id, sessionId) });
  if (!session || session.revokedAt || session.expiresAt < new Date()) throw new ApiError(E.SESSION_ENDED);
  const presented = sha256(secret);
  if (presented === session.refreshTokenHash) {
    const next = randomToken();
    await db
      .update(authSessions)
      .set({ previousTokenHash: session.refreshTokenHash, refreshTokenHash: sha256(next), lastUsedAt: new Date() })
      .where(eq(authSessions.id, session.id));
    return { session, refreshToken: `${session.id}.${next}` as string | null };
  }
  if (presented === session.previousTokenHash && Date.now() - session.lastUsedAt.getTime() < 30_000) {
    return { session, refreshToken: null };
  }
  await db.update(authSessions).set({ revokedAt: new Date(), revokeReason: 'refresh_token_reuse' }).where(eq(authSessions.id, session.id));
  throw new ApiError(E.SESSION_ENDED, { cause: 'refresh token reused' });
}

/** Reads the bearer token, then loads the user and their membership: a deactivated member loses access at once. */
export async function resolveAuth(db: Db, req: FastifyRequest): Promise<AuthContext | null> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  let claims: { sub?: string; sid?: unknown; org?: unknown };
  try {
    ({ payload: claims } = await jwtVerify(header.slice(7), jwtKey, { issuer: 'dmeet-api', audience: 'dmeet' }));
  } catch (err) {
    throw new ApiError(E.ACCESS_TOKEN_EXPIRED, { cause: err });
  }
  const userId = claims.sub;
  const sessionId = typeof claims.sid === 'string' ? claims.sid : null;
  if (!userId || !sessionId) throw new ApiError(E.ACCESS_TOKEN_EXPIRED, { cause: 'token without user or session' });

  const [session, user] = await Promise.all([
    db.query.authSessions.findFirst({ where: and(eq(authSessions.id, sessionId), isNull(authSessions.revokedAt)) }),
    db.query.users.findFirst({ where: eq(users.id, userId) }),
  ]);
  if (!session) throw new ApiError(E.SESSION_ENDED);
  if (!user || user.status !== 'active' || user.deletedAt) throw new ApiError(E.ACCOUNT_NOT_ACTIVE);

  const orgId = typeof claims.org === 'string' ? claims.org : null;
  const m = orgId ? await loadMembership(db, orgId, userId) : null;
  const platformRole = user.platformRole as PlatformRole;
  return {
    user,
    sessionId,
    orgId: m ? orgId : null,
    orgType: m?.orgType ?? null,
    member: m?.member ?? null,
    roleRef: m?.roleRef ?? null,
    isOwner: m?.isOwner ?? false,
    platformRole,
    permissions: permissionsFor(m ? { isOwner: m.isOwner, roleKey: m.roleRef?.key ?? null, rolePermissions: m.rolePermissions } : null, platformRole),
  };
}

export function requireAuth(req: FastifyRequest): AuthContext {
  if (!req.auth) throw new ApiError(E.SIGN_IN_REQUIRED);
  return req.auth;
}

export function requirePermission(req: FastifyRequest, permission: Permission): AuthContext {
  const auth = requireAuth(req);
  if (!auth.permissions.includes(permission)) throw new ApiError(E.PERMISSION_MISSING, { cause: permission });
  return auth;
}

export type OrgAuth = AuthContext & { orgId: string; member: MemberRow; orgType: 'personal' | 'company' };

/** The active company (or personal workspace), required for company pages. */
export function requireOrg(req: FastifyRequest, permission?: Permission): OrgAuth {
  const auth = permission ? requirePermission(req, permission) : requireAuth(req);
  if (!auth.orgId || !auth.member || !auth.orgType) throw new ApiError(E.COMPANY_NOT_CHOSEN);
  return auth as OrgAuth;
}

/** A real company (not a personal workspace): roles, people, domains and join requests exist only there. */
export function requireCompany(req: FastifyRequest, permission?: Permission): OrgAuth {
  const auth = requireOrg(req, permission);
  if (auth.orgType !== 'company') throw new ApiError(E.COMPANIES_ONLY);
  return auth;
}
