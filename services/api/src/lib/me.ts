import { and, asc, eq } from 'drizzle-orm';
import { legacyRole, permissionsFor, type MeResponse, type MembershipDto, type PlatformRole, type UserDto } from '@dmeet/contracts';
import { orgMembers, orgRoles, organizations, type Db } from '@dmeet/db';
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

type Membership = MembershipDto & { rolePermissions: string[] };

async function membershipRows(db: Db, userId: string): Promise<Membership[]> {
  const rows = await db
    .select({ member: orgMembers, org: organizations, role: orgRoles })
    .from(orgMembers)
    .innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .leftJoin(orgRoles, eq(orgRoles.id, orgMembers.roleId))
    .where(and(eq(orgMembers.userId, userId), eq(orgMembers.status, 'active')))
    .orderBy(asc(orgMembers.joinedAt));
  return rows.map(({ member, org, role }) => {
    const isOwner = org.ownerUserId === userId;
    return {
      orgId: org.id,
      orgName: org.name,
      orgSlug: org.slug,
      orgType: org.type as 'personal' | 'company',
      role: legacyRole(isOwner, role?.key ?? null),
      roleRef: role ? { id: role.id, key: role.key, name: role.name } : null,
      isOwner,
      memberId: member.id,
      rolePermissions: role?.permissions ?? [],
    };
  });
}

export async function memberships(db: Db, userId: string): Promise<MembershipDto[]> {
  return (await membershipRows(db, userId)).map(({ rolePermissions: _, ...m }) => m);
}

/** The org a new session starts in: the last used one if still a member, else the first. */
export function pickOrg(list: MembershipDto[], preferred: string | null | undefined): string | null {
  return list.find((m) => m.orgId === preferred)?.orgId ?? list[0]?.orgId ?? null;
}

export async function meResponse(db: Db, user: UserRow, activeOrgId: string | null): Promise<MeResponse> {
  const rows = await membershipRows(db, user.id);
  const active = rows.find((m) => m.orgId === activeOrgId) ?? null;
  return {
    user: userDto(user),
    memberships: rows.map(({ rolePermissions: _, ...m }) => m),
    activeOrgId: active?.orgId ?? null,
    role: active?.role ?? null,
    roleRef: active?.roleRef ?? null,
    isOwner: active?.isOwner ?? false,
    permissions: permissionsFor(
      active ? { isOwner: active.isOwner, roleKey: active.roleRef?.key ?? null, rolePermissions: active.rolePermissions } : null,
      user.platformRole as PlatformRole,
    ),
  };
}
