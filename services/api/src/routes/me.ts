import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { changePasswordSchema, switchOrgSchema, updateMeSchema, type AuthResponse, type DeviceSessionDto } from '@dmeet/contracts';
import { authSessions, users } from '@dmeet/db';
import type { Deps } from '../app.js';
import { audit } from '../lib/audit.js';
import { requireAuth, signAccessToken } from '../lib/auth.js';
import { DEVICE_SESSION_NOT_FOUND, NOT_MEMBER_OF_COMPANY, PASSWORD_CONFIRM_WRONG, PASSWORD_UNCHANGED } from '@dmeet/core/errors';
import { ApiError, parse } from '../lib/errors.js';
import { meResponse, memberships } from '../lib/me.js';
import { verifyPassword } from '../lib/crypto.js';
import { perUserLimit } from '../lib/org-scope.js';
import { clearPasswordTries, countPasswordTry } from '../lib/password-tries.js';
import { assertUncommonPassword, changePassword, passwordAccount, passwordChangedEmail } from '../lib/passwords.js';

export async function meRoutes(app: FastifyInstance, { db, valkey }: Deps) {
  app.get('/me', async (req) => {
    const auth = requireAuth(req);
    return meResponse(db, auth.user, auth.orgId);
  });

  app.patch('/me', async (req) => {
    const auth = requireAuth(req);
    const body = parse(updateMeSchema, req.body);
    const [user] = await db
      .update(users)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(users.id, auth.user.id))
      .returning();
    return meResponse(db, user!, auth.orgId);
  });

  /**
   * Change your password (with the current one). Every other device is signed out at once; this one
   * stays. A meeting someone is already in isn't cut off: join tickets don't depend on the session.
   */
  app.post('/me/password', { config: perUserLimit(5, '1 minute') }, async (req, reply) => {
    const auth = requireAuth(req);
    const body = parse(changePasswordSchema, req.body);
    const tries = { valkey, req, email: auth.user.email };
    await countPasswordTry(tries);
    const account = await passwordAccount(db, auth.user.id);
    if (!account || !(await verifyPassword(account.passwordHash, body.currentPassword))) throw new ApiError(PASSWORD_CONFIRM_WRONG);
    await clearPasswordTries(tries);
    if (body.newPassword === body.currentPassword) throw new ApiError(PASSWORD_UNCHANGED);
    assertUncommonPassword(body.newPassword, auth.user.email);
    await changePassword(db, {
      accountId: account.id,
      checkedHash: account.passwordHash,
      userId: auth.user.id,
      keepSessionId: auth.sessionId,
      newPassword: body.newPassword,
    });
    await audit(db, req, { orgId: auth.orgId, actorUserId: auth.user.id, action: 'user.password_changed', targetType: 'user', targetId: auth.user.id });
    await valkey.queueEmail(passwordChangedEmail(auth.user));
    return reply.code(204).send();
  });

  /** Switch the active company: a new access token for it. */
  app.post('/session/org', async (req) => {
    const auth = requireAuth(req);
    const { orgId } = parse(switchOrgSchema, req.body);
    const list = await memberships(db, auth.user.id);
    if (!list.some((m) => m.orgId === orgId)) throw new ApiError(NOT_MEMBER_OF_COMPANY);
    await db.update(authSessions).set({ activeOrgId: orgId }).where(eq(authSessions.id, auth.sessionId));
    const [user] = await db.update(users).set({ lastActiveOrgId: orgId }).where(eq(users.id, auth.user.id)).returning();
    const token = await signAccessToken(auth.user.id, auth.sessionId, orgId);
    return { ...token, me: await meResponse(db, user!, orgId) } satisfies AuthResponse;
  });

  /** Signed-in devices. */
  app.get('/me/sessions', async (req) => {
    const auth = requireAuth(req);
    const rows = await db
      .select()
      .from(authSessions)
      .where(and(eq(authSessions.userId, auth.user.id), isNull(authSessions.revokedAt), gt(authSessions.expiresAt, new Date())))
      .orderBy(desc(authSessions.lastUsedAt));
    return rows.map((s): DeviceSessionDto => ({
      id: s.id,
      platform: s.platform,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      lastUsedAt: s.lastUsedAt.toISOString(),
      current: s.id === auth.sessionId,
    }));
  });

  app.delete<{ Params: { id: string } }>('/me/sessions/:id', async (req, reply) => {
    const auth = requireAuth(req);
    const [row] = await db
      .update(authSessions)
      .set({ revokedAt: new Date(), revokeReason: 'signed_out_remotely' })
      .where(and(eq(authSessions.id, req.params.id), eq(authSessions.userId, auth.user.id)))
      .returning({ id: authSessions.id });
    if (!row) throw new ApiError(DEVICE_SESSION_NOT_FOUND);
    await audit(db, req, { orgId: auth.orgId, actorUserId: auth.user.id, action: 'session.revoked', targetType: 'session', targetId: row.id });
    return reply.code(204).send();
  });
}
