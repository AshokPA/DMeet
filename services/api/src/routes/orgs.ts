import { and, count, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { updateOrgSchema, pageQuery, type AuditEntryDto, type OrgDto } from '@dmeet/contracts';
import { auditLogs, orgMembers, organizations, users } from '@dmeet/db';
import type { Deps } from '../app.js';
import { audit } from '../lib/audit.js';
import { cursorText, decodeCursor, keysetCursor, olderThan, toPage } from '../lib/page.js';
import { COMPANY_NOT_FOUND } from '@dmeet/core/errors';
import { ApiError, parse } from '../lib/errors.js';
import { activeOrg, type OrgParams } from '../lib/org-scope.js';
import { republishOrgMeetings } from '../lib/policy.js';

function orgDto(org: typeof organizations.$inferSelect, memberCount: number): OrgDto {
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    type: org.type as OrgDto['type'],
    meetingDefaults: (org.settings.meetingDefaults ?? {}) as OrgDto['meetingDefaults'],
    createdAt: org.createdAt.toISOString(),
    memberCount,
    ownerless: org.type === 'company' && !org.ownerUserId,
  };
}

export async function orgRoutes(app: FastifyInstance, deps: Deps) {
  const { db } = deps;

  const memberCount = async (orgId: string) =>
    (
      await db
        .select({ n: count() })
        .from(orgMembers)
        .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.status, 'active')))
    )[0]?.n ?? 0;

  app.get<OrgParams>('/orgs/:orgId', async (req) => {
    const auth = activeOrg(req);
    const org = await db.query.organizations.findFirst({ where: eq(organizations.id, auth.orgId) });
    if (!org) throw new ApiError(COMPANY_NOT_FOUND);
    return orgDto(org, await memberCount(org.id));
  });

  app.patch<OrgParams>('/orgs/:orgId', async (req) => {
    const auth = activeOrg(req, 'org.settings');
    const body = parse(updateOrgSchema, req.body);
    const org = await db.query.organizations.findFirst({ where: eq(organizations.id, auth.orgId) });
    if (!org) throw new ApiError(COMPANY_NOT_FOUND);
    const settings = body.meetingDefaults ? { ...org.settings, meetingDefaults: body.meetingDefaults } : org.settings;
    const [updated] = await db
      .update(organizations)
      .set({ name: body.name ?? org.name, settings, updatedAt: new Date() })
      .where(eq(organizations.id, org.id))
      .returning();
    await audit(db, req, { orgId: org.id, actorUserId: auth.user.id, action: 'org.updated', targetType: 'org', targetId: org.id, metadata: body });
    if (body.meetingDefaults) await republishOrgMeetings(deps, org.id);
    return orgDto(updated!, await memberCount(org.id));
  });

  // ---------------------------------------------------------------- audit log

  app.get<OrgParams & { Querystring: Record<string, string> }>('/orgs/:orgId/audit-log', async (req) => {
    const auth = activeOrg(req, 'audit.view');
    const { cursor: raw, limit } = parse(pageQuery, req.query);
    const cursor = decodeCursor(raw, keysetCursor);
    const rows = await db
      .select({ a: auditLogs, actorName: users.displayName, t: cursorText(auditLogs.createdAt) })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorUserId))
      .where(and(eq(auditLogs.orgId, auth.orgId), olderThan(auditLogs.createdAt, auditLogs.id, cursor)))
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(limit + 1);
    return toPage(
      rows,
      limit,
      (shown) =>
        shown.map(({ a, actorName }): AuditEntryDto => ({
          id: a.id,
          at: a.createdAt.toISOString(),
          actorName,
          action: a.action,
          targetType: a.targetType,
          targetId: a.targetId,
          metadata: a.metadata,
        })),
      (r) => ({ t: r.t, id: r.a.id }),
    );
  });
}
