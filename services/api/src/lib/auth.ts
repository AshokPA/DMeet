import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { jwtVerify, SignJWT } from 'jose';
import { permissionsFor, type OrgRole, type Permission, type PlatformRole } from '@dmeet/contracts';
import { authSessions, orgMembers, users, type Db } from '@dmeet/db';
import { config } from '../config.js';
import { hashIp, randomToken, sha256 } from './crypto.js';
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
  member: MemberRow | null;
  role: OrgRole | null;
  platformRole: PlatformRole;
  permissions: Permission[];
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
export async function createSession(db: Db, req: FastifyRequest, userId: string, orgId: string | null) {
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
  if (!sessionId || !secret || !/^[0-9a-f-]{36}$/.test(sessionId)) throw new ApiError('unauthorized', 'Please sign in.');
  const session = await db.query.authSessions.findFirst({ where: eq(authSessions.id, sessionId) });
  if (!session || session.revokedAt || session.expiresAt < new Date()) throw new ApiError('unauthorized', 'Please sign in again.');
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
  throw new ApiError('unauthorized', 'Please sign in again.');
}

/** Reads the bearer token, then loads the user and their membership: a deactivated member loses access at once. */
export async function resolveAuth(db: Db, req: FastifyRequest): Promise<AuthContext | null> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  let claims: { sub?: string; sid?: unknown; org?: unknown };
  try {
    ({ payload: claims } = await jwtVerify(header.slice(7), jwtKey, { issuer: 'dmeet-api', audience: 'dmeet' }));
  } catch {
    throw new ApiError('unauthorized', 'Your sign-in expired.');
  }
  const userId = claims.sub;
  const sessionId = typeof claims.sid === 'string' ? claims.sid : null;
  if (!userId || !sessionId) throw new ApiError('unauthorized', 'Your sign-in expired.');

  const [session, user] = await Promise.all([
    db.query.authSessions.findFirst({ where: and(eq(authSessions.id, sessionId), isNull(authSessions.revokedAt)) }),
    db.query.users.findFirst({ where: eq(users.id, userId) }),
  ]);
  if (!session || !user || user.status !== 'active' || user.deletedAt) throw new ApiError('unauthorized', 'Please sign in again.');

  const orgId = typeof claims.org === 'string' ? claims.org : null;
  const member = orgId
    ? ((await db.query.orgMembers.findFirst({ where: and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId), eq(orgMembers.status, 'active')) })) ?? null)
    : null;
  const role = (member?.role as OrgRole | undefined) ?? null;
  const platformRole = user.platformRole as PlatformRole;
  return { user, sessionId, orgId: member ? orgId : null, member, role, platformRole, permissions: permissionsFor(role, platformRole) };
}

export function requireAuth(req: FastifyRequest): AuthContext {
  if (!req.auth) throw new ApiError('unauthorized', 'Please sign in.');
  return req.auth;
}

export function requirePermission(req: FastifyRequest, permission: Permission): AuthContext {
  const auth = requireAuth(req);
  if (!auth.permissions.includes(permission)) throw new ApiError('forbidden', 'Your role does not allow this.');
  return auth;
}

/** The active company, required for company pages. */
export function requireOrg(req: FastifyRequest, permission?: Permission): AuthContext & { orgId: string; member: MemberRow; role: OrgRole } {
  const auth = permission ? requirePermission(req, permission) : requireAuth(req);
  if (!auth.orgId || !auth.member || !auth.role) throw new ApiError('forbidden', 'Choose a company first.');
  return auth as AuthContext & { orgId: string; member: MemberRow; role: OrgRole };
}
