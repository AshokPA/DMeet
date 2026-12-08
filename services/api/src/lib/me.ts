import { and, asc, eq } from 'drizzle-orm';
import { permissionsFor, type MeResponse, type MembershipDto, type OrgRole, type PlatformRole, type UserDto } from '@dmeet/contracts';
import { orgMembers, organizations, type Db } from '@dmeet/db';
import type { UserRow } from './auth.js';

export function userDto(user: UserRow): UserDto {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    locale: user.locale,
    timezone: user.timezone,
    platformRole: user.platformRole as PlatformRole,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function memberships(db: Db, userId: string): Promise<MembershipDto[]> {
  const rows = await db
    .select({ member: orgMembers, org: organizations })
    .from(orgMembers)
    .innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .where(and(eq(orgMembers.userId, userId), eq(orgMembers.status, 'active')))
    .orderBy(asc(orgMembers.joinedAt));
  return rows.map(({ member, org }) => ({
    orgId: org.id,
    orgName: org.name,
    orgSlug: org.slug,
    orgType: org.type as 'personal' | 'company',
    role: member.role as OrgRole,
    memberId: member.id,
  }));
}

/** The org a new session starts in: the last used one if still a member, else the first. */
export function pickOrg(list: MembershipDto[], preferred: string | null | undefined): string | null {
  return list.find((m) => m.orgId === preferred)?.orgId ?? list[0]?.orgId ?? null;
}

export async function meResponse(db: Db, user: UserRow, activeOrgId: string | null): Promise<MeResponse> {
  const list = await memberships(db, user.id);
  const active = list.find((m) => m.orgId === activeOrgId) ?? null;
  return {
    user: userDto(user),
    memberships: list,
    activeOrgId: active?.orgId ?? null,
    role: active?.role ?? null,
    permissions: permissionsFor(active?.role ?? null, user.platformRole as PlatformRole),
  };
}
