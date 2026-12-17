import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import {
  createCompanySchema,
  ownerInvitationSchema,
  pageQuery,
  type EmailStatusDto,
  type OwnerInvitationCreatedDto,
  type PlatformCompanyCreatedDto,
  type PlatformOrgDto,
} from '@dmeet/contracts';
import { meetings, orgInvitations, orgMembers, organizations, users } from '@dmeet/db';
import type { Deps } from '../app.js';
import { audit } from '../lib/audit.js';
import { requirePermission } from '../lib/auth.js';
import { builtInRole, createCompany } from '../lib/company.js';
import { COMPANY_ALREADY_HAS_PEOPLE, COMPANY_NOT_FOUND, INVITATION_NOT_FOUND, OWNER_LINK_SENT_MEANWHILE } from '@dmeet/core/errors';
import { ApiError, parse } from '../lib/errors.js';
import { idempotencyKey, idempotent } from '../lib/idempotency.js';
import { createInvitation, invitationDto, emailInvitation } from '../lib/invitations.js';
import { readMailStatus } from '../lib/mail-status.js';
import { perUserLimit, pgCode, UNIQUE_VIOLATION } from '../lib/org-scope.js';
import { cursorText, decodeCursor, keysetCursor, olderThan, toPage } from '../lib/page.js';
import type { Tx } from '../lib/personal-workspace.js';
import { canStaffInviteOwner, invitationStatus } from '../lib/registration.js';

type OrgRow = typeof organizations.$inferSelect;
type CompanyParams = { Params: { orgId: string } };
const isUuid = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const staffLimit = perUserLimit(30, '1 hour');
const taken = () => new ApiError(COMPANY_ALREADY_HAS_PEOPLE);

/**
 * Locks a company for a Super admin invitation change and checks that staff may still make one:
 * no owner, nobody in it. Not a company (or a personal workspace): 404.
 */
async function lockClaimable(tx: Tx, orgId: string): Promise<OrgRow> {
  const [org] = await tx.select().from(organizations).where(eq(organizations.id, orgId)).for('update');
  if (!org || org.type !== 'company') throw new ApiError(COMPANY_NOT_FOUND);
  const [n] = await tx.select({ n: count() }).from(orgMembers).where(eq(orgMembers.orgId, orgId));
  if (!canStaffInviteOwner({ type: org.type, ownerUserId: org.ownerUserId, memberCount: n?.n ?? 0 })) throw taken();
  return org;
}

/** DMeet staff: every company, creating companies and their Super admin invitation. */
export async function platformRoutes(app: FastifyInstance, deps: Deps) {
  const { db } = deps;

  app.get<{ Querystring: Record<string, string> }>('/platform/orgs', async (req) => {
    requirePermission(req, 'platform.view');
    const { cursor: raw, limit } = parse(pageQuery, req.query);
    const cursor = decodeCursor(raw, keysetCursor);
    const rows = await db
      .select({ o: organizations, t: cursorText(organizations.createdAt) })
      .from(organizations)
      .where(olderThan(organizations.createdAt, organizations.id, cursor))
      .orderBy(desc(organizations.createdAt), desc(organizations.id))
      .limit(limit + 1);
    return toPage(
      rows,
      limit,
      (shown) => platformOrgs(shown.map((r) => r.o)),
      (r) => ({ t: r.t, id: r.o.id }),
    );
  });

  /** Whether the server can send email (the Platform page shows a banner when it can't). */
  app.get('/platform/email-status', async (req) => {
    requirePermission(req, 'platform.manage');
    const status = await readMailStatus(deps.valkey, req.log);
    return {
      state: status?.state ?? 'stopped',
      since: status?.since ?? null,
      sentLast24h: status?.sentLast24h ?? 0,
      dailyLimit: status?.dailyLimit ?? 0,
      waiting: status?.waiting ?? 0,
    } satisfies EmailStatusDto;
  });

  /**
   * A new company, with nobody in it yet, and its Super admin invitation (48 hours). Whoever accepts
   * takes the owner seat. Send an Idempotency-Key: a retry returns the same company (with no link).
   */
  app.post('/platform/companies', { config: staffLimit }, async (req, reply) => {
    const auth = requirePermission(req, 'platform.manage');
    const body = parse(createCompanySchema, req.body);
    const result = await idempotent(
      deps.valkey,
      idempotencyKey(req, 'platform-company', auth.user.id),
      async () => {
        const created = await db.transaction(async (tx) => {
          const { org, admin } = await createCompany(tx, { name: body.name, createdByUserId: auth.user.id, ownerUserId: null });
          const invite = await createInvitation(tx, { orgId: org.id, email: body.ownerEmail, role: admin, grantsOwner: true, invitedByUserId: auth.user.id });
          return { org, ...invite };
        });
        const emailed = await emailInvitation({ db, valkey: deps.valkey, log: req.log }, { row: created.row, link: created.link, orgName: created.org.name, inviter: auth.user });
        await audit(db, req, {
          orgId: created.org.id,
          actorUserId: auth.user.id,
          action: 'org.created_by_staff',
          targetType: 'org',
          targetId: created.org.id,
          metadata: { name: body.name, ownerEmail: body.ownerEmail },
        });
        const [org] = await platformOrgs([created.org]);
        return { id: created.org.id, value: { org: org!, link: created.link, emailed } satisfies PlatformCompanyCreatedDto };
      },
      async (id): Promise<PlatformCompanyCreatedDto> => {
        const row = await db.query.organizations.findFirst({ where: eq(organizations.id, id) });
        if (!row) throw new ApiError(COMPANY_NOT_FOUND);
        const [org] = await platformOrgs([row]);
        return { org: org!, link: null, emailed: false };
      },
    );
    return reply.code(201).send(result);
  });

  /** A new Super admin invitation (the email may change) for a company nobody has joined yet. The old link stops working. */
  app.post<CompanyParams>('/platform/companies/:orgId/owner-invitation', { config: staffLimit }, async (req, reply) => {
    const auth = requirePermission(req, 'platform.manage');
    const body = parse(ownerInvitationSchema, req.body);
    if (!isUuid(req.params.orgId)) throw new ApiError(COMPANY_NOT_FOUND);
    const result = await db
      .transaction(async (tx) => {
        const org = await lockClaimable(tx, req.params.orgId);
        const admin = await builtInRole(tx, org.id, 'admin');
        const invite = await createInvitation(tx, { orgId: org.id, email: body.email, role: admin, grantsOwner: true, invitedByUserId: auth.user.id });
        return { org, admin, ...invite };
      })
      .catch((err: unknown) => {
        // Two staff members sending at once: the partial unique index lets one win.
        throw pgCode(err) === UNIQUE_VIOLATION ? new ApiError(OWNER_LINK_SENT_MEANWHILE) : err;
      });
    const emailed = await emailInvitation({ db, valkey: deps.valkey, log: req.log }, { row: result.row, link: result.link, orgName: result.org.name, inviter: auth.user });
    const previous = result.replaced.find((r) => r.grantsOwner);
    await audit(db, req, {
      orgId: result.org.id,
      actorUserId: auth.user.id,
      action: 'owner_invitation.sent',
      targetType: 'invitation',
      targetId: result.row.id,
      metadata: { email: body.email, previousEmail: previous?.email ?? null },
    });
    return reply.code(201).send({ invitation: invitationDto(result.row, result.admin, auth.user.displayName), link: result.link, emailed } satisfies OwnerInvitationCreatedDto);
  });

  /** Withdraw the Super admin invitation of a company nobody has joined yet. */
  app.delete<CompanyParams>('/platform/companies/:orgId/owner-invitation', async (req, reply) => {
    const auth = requirePermission(req, 'platform.manage');
    if (!isUuid(req.params.orgId)) throw new ApiError(COMPANY_NOT_FOUND);
    const revoked = await db.transaction(async (tx) => {
      const org = await lockClaimable(tx, req.params.orgId);
      const [row] = await tx
        .update(orgInvitations)
        .set({ status: 'revoked' })
        .where(and(eq(orgInvitations.orgId, org.id), eq(orgInvitations.grantsOwner, true), eq(orgInvitations.status, 'pending')))
        .returning();
      if (!row) throw new ApiError(INVITATION_NOT_FOUND);
      return row;
    });
    await audit(db, req, {
      orgId: revoked.orgId,
      actorUserId: auth.user.id,
      action: 'owner_invitation.revoked',
      targetType: 'invitation',
      targetId: revoked.id,
      metadata: { email: revoked.email },
    });
    return reply.code(204).send();
  });

  /** The Platform table rows: counts, the Super admin's name and the pending owner invitation, each in one batched query. */
  async function platformOrgs(orgs: OrgRow[]): Promise<PlatformOrgDto[]> {
    const ids = orgs.map((o) => o.id);
    if (!ids.length) return [];
    const ownerIds = orgs.map((o) => o.ownerUserId).filter((id): id is string => !!id);
    const [members, meetingCounts, owners, invites] = await Promise.all([
      db
        .select({ orgId: orgMembers.orgId, active: sql<number>`count(*) filter (where ${orgMembers.status} = 'active')`.mapWith(Number), all: count() })
        .from(orgMembers)
        .where(inArray(orgMembers.orgId, ids))
        .groupBy(orgMembers.orgId),
      db.select({ orgId: meetings.orgId, n: count() }).from(meetings).where(inArray(meetings.orgId, ids)).groupBy(meetings.orgId),
      ownerIds.length ? db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, ownerIds)) : Promise.resolve([]),
      // Served by org_invitations_owner_pending_uq (one pending Super admin invitation per company).
      db
        .select({ i: orgInvitations, inviter: users.displayName })
        .from(orgInvitations)
        .leftJoin(users, eq(users.id, orgInvitations.invitedByUserId))
        .where(and(inArray(orgInvitations.orgId, ids), eq(orgInvitations.grantsOwner, true), eq(orgInvitations.status, 'pending'))),
    ]);
    return orgs.map((o) => {
      const m = members.find((r) => r.orgId === o.id);
      const invite = invites.find((r) => r.i.orgId === o.id);
      return {
        id: o.id,
        name: o.name,
        type: o.type as PlatformOrgDto['type'],
        memberCount: m?.active ?? 0,
        meetingCount: meetingCounts.find((r) => r.orgId === o.id)?.n ?? 0,
        createdAt: o.createdAt.toISOString(),
        ownerless: o.type === 'company' && !o.ownerUserId,
        ownerName: owners.find((u) => u.id === o.ownerUserId)?.name ?? null,
        ownerInvitation: invite
          ? {
              email: invite.i.email,
              status: invitationStatus(invite.i) === 'expired' ? 'expired' : 'pending',
              expiresAt: invite.i.expiresAt.toISOString(),
              createdAt: invite.i.createdAt.toISOString(),
              invitedByName: invite.inviter,
            }
          : null,
        claimable: canStaffInviteOwner({ type: o.type, ownerUserId: o.ownerUserId, memberCount: m?.all ?? 0 }),
      };
    });
  }
}
