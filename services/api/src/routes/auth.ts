import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { loginSchema, registerSchema, type AuthResponse } from '@dmeet/contracts';
import { authAccounts, authSessions, orgInvitations, orgMembers, organizations, users } from '@dmeet/db';
import type { Deps } from '../app.js';
import { audit } from '../lib/audit.js';
import { clearRefreshCookie, createSession, REFRESH_COOKIE, rotateRefreshToken, setRefreshCookie, signAccessToken } from '../lib/auth.js';
import { fakeVerify, hashPassword, sha256, slugify, verifyPassword } from '../lib/crypto.js';
import { ApiError, parse } from '../lib/errors.js';
import { meResponse, memberships, pickOrg } from '../lib/me.js';

const authLimit = { rateLimit: { max: 10, timeWindow: '1 minute' } };

export async function authRoutes(app: FastifyInstance, { db }: Deps) {
  /** Sign up. Creates a company (or a personal workspace), or joins the company of an invitation. */
  app.post('/auth/register', { config: authLimit }, async (req, reply) => {
    const body = parse(registerSchema, req.body);
    const exists = await db.query.users.findFirst({ where: eq(users.email, body.email), columns: { id: true } });
    if (exists) throw new ApiError('conflict', 'An account with this email already exists. Sign in instead.');

    const invitation = body.inviteToken
      ? await db.query.orgInvitations.findFirst({ where: eq(orgInvitations.tokenHash, sha256(body.inviteToken)) })
      : null;
    if (body.inviteToken) {
      if (!invitation || invitation.status !== 'pending' || invitation.expiresAt < new Date()) throw new ApiError('not-found', 'This invitation is no longer valid.');
      if (invitation.email.toLowerCase() !== body.email) throw new ApiError('forbidden', `This invitation is for ${invitation.email}.`);
    }

    const passwordHash = await hashPassword(body.password);
    const { user, orgId } = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email: body.email, displayName: body.displayName, emailVerifiedAt: invitation ? new Date() : null })
        .returning();
      await tx.insert(authAccounts).values({ userId: user!.id, provider: 'password', providerAccountId: body.email, passwordHash });

      let orgId: string;
      if (invitation) {
        orgId = invitation.orgId;
        await tx.insert(orgMembers).values({ orgId, userId: user!.id, role: invitation.role, source: 'invite', invitedByMemberId: invitation.invitedByMemberId });
        await tx.update(orgInvitations).set({ status: 'accepted', acceptedAt: new Date(), acceptedByUserId: user!.id }).where(eq(orgInvitations.id, invitation.id));
      } else {
        const company = body.companyName?.trim();
        const name = company || `${body.displayName}'s workspace`;
        const [org] = await tx
          .insert(organizations)
          .values({ type: company ? 'company' : 'personal', name, slug: slugify(name), createdByUserId: user!.id })
          .returning({ id: organizations.id });
        orgId = org!.id;
        await tx.insert(orgMembers).values({ orgId, userId: user!.id, role: 'owner', source: 'signup' });
        if (!company) await tx.update(users).set({ personalOrgId: orgId }).where(eq(users.id, user!.id));
      }
      const [updated] = await tx.update(users).set({ lastActiveOrgId: orgId, lastLoginAt: new Date() }).where(eq(users.id, user!.id)).returning();
      return { user: updated!, orgId };
    });

    const session = await createSession(db, req, user.id, orgId);
    setRefreshCookie(reply, session.refreshToken);
    await audit(db, req, { orgId, actorUserId: user.id, action: invitation ? 'invitation.accepted' : 'user.registered', targetType: 'user', targetId: user.id });
    const token = await signAccessToken(user.id, session.sessionId, orgId);
    const response: AuthResponse = { ...token, me: await meResponse(db, user, orgId) };
    return reply.code(201).send(response);
  });

  app.post('/auth/login', { config: authLimit }, async (req, reply) => {
    const body = parse(loginSchema, req.body);
    const user = await db.query.users.findFirst({ where: eq(users.email, body.email) });
    const account = user
      ? await db.query.authAccounts.findFirst({ where: and(eq(authAccounts.userId, user.id), eq(authAccounts.provider, 'password')) })
      : null;
    const ok = account?.passwordHash ? await verifyPassword(account.passwordHash, body.password) : await fakeVerify();
    if (!user || !ok) throw new ApiError('unauthorized', 'The email or password is not right.');
    if (user.status !== 'active') throw new ApiError('forbidden', 'This account is deactivated.');

    const orgId = pickOrg(await memberships(db, user.id), user.lastActiveOrgId);
    const [updated] = await db.update(users).set({ lastLoginAt: new Date(), lastActiveOrgId: orgId }).where(eq(users.id, user.id)).returning();
    const session = await createSession(db, req, user.id, orgId);
    setRefreshCookie(reply, session.refreshToken);
    await audit(db, req, { orgId, actorUserId: user.id, action: 'user.signed_in', targetType: 'user', targetId: user.id });
    const token = await signAccessToken(user.id, session.sessionId, orgId);
    return { ...token, me: await meResponse(db, updated!, orgId) } satisfies AuthResponse;
  });

  /** New access token from the refresh cookie (rotates the cookie). */
  app.post('/auth/refresh', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    // No session cookie at all: a visitor who isn't signed in. 204, so browsers don't log an error.
    if (!req.cookies[REFRESH_COOKIE]) return reply.code(204).send();
    const { session, refreshToken } = await rotateRefreshToken(db, req.cookies[REFRESH_COOKIE]);
    const user = await db.query.users.findFirst({ where: eq(users.id, session.userId) });
    if (!user || user.status !== 'active') throw new ApiError('unauthorized', 'Please sign in again.');
    if (refreshToken) setRefreshCookie(reply, refreshToken);
    const orgId = pickOrg(await memberships(db, user.id), session.activeOrgId);
    const token = await signAccessToken(user.id, session.id, orgId);
    return { ...token, me: await meResponse(db, user, orgId) } satisfies AuthResponse;
  });

  app.post('/auth/logout', async (req, reply) => {
    const [sessionId] = (req.cookies[REFRESH_COOKIE] ?? '').split('.');
    if (sessionId && /^[0-9a-f-]{36}$/.test(sessionId)) {
      await db.update(authSessions).set({ revokedAt: new Date(), revokeReason: 'signed_out' }).where(eq(authSessions.id, sessionId));
    }
    clearRefreshCookie(reply);
    return reply.code(204).send();
  });
}
