/**
 * Company roles and what each one may do. The API checks these on every request; the apps use the
 * same rules only to decide which pages and buttons to show.
 *
 * Model (docs/designs/employee-accounts-and-roles.md): every company has two built-in roles, Admin
 * (fixed: every company permission) and Employee (its permissions can be edited), plus custom roles.
 * A role is a named set of permissions from `PERMISSIONS`. Every member holds exactly one role. Above
 * the roles sits one owner seat per company (`organizations.owner_user_id`), shown as "Super admin".
 */

/** DMeet staff role, across every company. Not a company role. */
export const PLATFORM_ROLES = ['none', 'platform_admin'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

/**
 * Every permission, as `'<area>.<action>'`. The list only grows: a new feature (chat, for example)
 * adds strings here and an area in `PERMISSION_AREAS`; the data model doesn't change.
 */
export const PERMISSIONS = [
  /** Create instant and scheduled meetings in the company. */
  'meetings.create',
  /** Edit or cancel any meeting of the company, not only your own. */
  'meetings.manage_all',
  /** Insights for meetings you organize or co-host. */
  'insights.view_own',
  /** Insights for every session of the company. */
  'insights.view_all',
  /** See the company's people directory. */
  'members.view',
  /** Invite people, give roles, deactivate members. */
  'members.manage',
  /** Create, edit and delete custom roles, and edit Employee. */
  'roles.manage',
  /** Change the company name and meeting policy. */
  'org.settings',
  /** Read the company's audit log. */
  'audit.view',
  /** DMeet staff: every company and every session, including meetings without a company. */
  'platform.view',
  /** DMeet staff: create companies and send their Super admin invitation. */
  'platform.manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** DMeet staff permissions: never part of a company role. */
const PLATFORM_PERMISSIONS = ['platform.view', 'platform.manage'] as const;
/** Permissions a company role can hold: everything except DMeet staff access. */
export type CompanyPermission = Exclude<Permission, (typeof PLATFORM_PERMISSIONS)[number]>;
export const COMPANY_PERMISSIONS = PERMISSIONS.filter((p): p is CompanyPermission => !(PLATFORM_PERMISSIONS as readonly string[]).includes(p));

/**
 * Permissions grouped by area, for the Roles editor (one section per area, in `order`) and for
 * labels (`permissionAreas.<area>` in the locales). Every company permission is in exactly one area.
 * Chat will add a `chat` area here.
 */
export const PERMISSION_AREAS = {
  meetings: { order: 1, permissions: ['meetings.create', 'meetings.manage_all'] },
  insights: { order: 2, permissions: ['insights.view_own', 'insights.view_all'] },
  people: { order: 3, permissions: ['members.view', 'members.manage', 'roles.manage'] },
  company: { order: 4, permissions: ['org.settings', 'audit.view'] },
} as const satisfies Record<string, { order: number; permissions: readonly CompanyPermission[] }>;
export type PermissionArea = keyof typeof PERMISSION_AREAS;

/** The areas in display order. */
export function permissionAreas(): { area: PermissionArea; permissions: readonly CompanyPermission[] }[] {
  return (Object.keys(PERMISSION_AREAS) as PermissionArea[])
    .sort((a, b) => PERMISSION_AREAS[a].order - PERMISSION_AREAS[b].order)
    .map((area) => ({ area, permissions: PERMISSION_AREAS[area].permissions }));
}

/** Roles every company has. They can't be deleted; Admin can't be edited, Employee can't be renamed. */
export const BUILT_IN_ROLES = ['admin', 'employee'] as const;
export type BuiltInRoleKey = (typeof BUILT_IN_ROLES)[number];

/** Admin has every company permission, computed (never stored), so a permission added later reaches it at once. */
export const ADMIN_PERMISSIONS: readonly CompanyPermission[] = COMPANY_PERMISSIONS;

/** A new company's Employee role (the same as the old "member" role). */
export const EMPLOYEE_DEFAULT_PERMISSIONS: readonly CompanyPermission[] = ['meetings.create', 'insights.view_own', 'members.view'];

/**
 * Permissions added after launch that every existing Employee role should also get. A release that
 * adds one ships a one-line data migration: `UPDATE org_roles SET permissions = array_append(...) WHERE key = 'employee'`.
 */
export const NEW_PERMISSION_DEFAULTS: Partial<Record<CompanyPermission, 'employee'>> = {};

/** At most this many custom roles per company (plus the two built-in ones). */
export const MAX_CUSTOM_ROLES = 50;

/** The old fixed roles. Still sent as `role` for one release, so a tab running the previous bundle keeps working. */
export type LegacyOrgRole = 'owner' | 'admin' | 'member' | 'guest';

/** What the API knows about one membership when it works out permissions. */
export interface MembershipGrant {
  /** Holds the company's owner seat (Super admin), or owns this personal workspace. */
  isOwner: boolean;
  /** `admin`, `employee`, or null for a custom role (or no role, in a personal workspace). */
  roleKey: string | null;
  /** The role's stored permissions; ignored for Admin and the owner. */
  rolePermissions: readonly string[];
}

const isCompanyPermission = (p: string): p is CompanyPermission => (COMPANY_PERMISSIONS as readonly string[]).includes(p);

/**
 * Permissions in the active company. The owner and Admin get every company permission; any other
 * role its stored list, filtered to known permissions (an unknown or removed string grants nothing).
 * A platform admin also gets `platform.view` and `platform.manage`.
 */
export function permissionsFor(grant: MembershipGrant | null, platformRole: PlatformRole = 'none'): Permission[] {
  const set = new Set<Permission>();
  if (grant) {
    const list: readonly string[] = grant.isOwner || grant.roleKey === 'admin' ? ADMIN_PERMISSIONS : grant.rolePermissions;
    for (const p of list) if (isCompanyPermission(p)) set.add(p);
  }
  if (platformRole === 'platform_admin') for (const p of PLATFORM_PERMISSIONS) set.add(p);
  return [...set];
}

export function can(permissions: readonly Permission[], permission: Permission): boolean {
  return permissions.includes(permission);
}

/** Every permission of `wanted` is in `held`. */
export function isSubset(wanted: readonly string[], held: readonly string[]): boolean {
  return wanted.every((p) => held.includes(p));
}

/** The permissions a role really grants (Admin: all of them; others: the known stored ones). */
export function rolePermissions(role: { key: string | null; permissions: readonly string[] }): CompanyPermission[] {
  return role.key === 'admin' ? [...ADMIN_PERMISSIONS] : role.permissions.filter(isCompanyPermission);
}

/**
 * May the actor give the target a new role? Needs `members.manage`; never yourself, never the
 * owner; and unless you are the owner, both the target's current role and the new one must hold only
 * permissions you hold (so nobody grants more than they have, or moves someone who has more).
 */
export function canGrantRole(input: {
  actorIsOwner: boolean;
  actorPermissions: readonly Permission[];
  targetIsOwner: boolean;
  targetIsSelf: boolean;
  currentRolePermissions: readonly string[];
  newRolePermissions: readonly string[];
}): boolean {
  if (!input.actorPermissions.includes('members.manage')) return false;
  if (input.targetIsSelf || input.targetIsOwner) return false;
  if (input.actorIsOwner) return true;
  return isSubset(input.currentRolePermissions, input.actorPermissions) && isSubset(input.newRolePermissions, input.actorPermissions);
}

/**
 * May the actor edit this role's permissions? Admin never; otherwise the owner, or a `roles.manage`
 * holder who holds every permission of both the current and the next set.
 */
export function canEditRole(input: {
  actorIsOwner: boolean;
  actorPermissions: readonly Permission[];
  roleKey: string | null;
  currentPermissions: readonly string[];
  nextPermissions: readonly string[];
}): boolean {
  if (input.roleKey === 'admin') return false;
  if (input.actorIsOwner) return true;
  if (!input.actorPermissions.includes('roles.manage')) return false;
  return isSubset(input.currentPermissions, input.actorPermissions) && isSubset(input.nextPermissions, input.actorPermissions);
}

/** The old fixed role for a membership: owner, then admin for the Admin role, else member. */
export function legacyRole(isOwner: boolean, roleKey: string | null): LegacyOrgRole {
  if (isOwner) return 'owner';
  return roleKey === 'admin' ? 'admin' : 'member';
}

/**
 * Role names a custom role can't take (compared ignoring case and spaces): the built-in roles, the
 * owner seat and DMeet staff, in English and Arabic.
 */
export const RESERVED_ROLE_NAMES = ['admin', 'employee', 'super admin', 'owner', 'platform admin', 'مسؤول', 'موظف', 'المسؤول الأعلى', 'المالك', 'مسؤول المنصة'] as const;

const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

export function isReservedRoleName(name: string): boolean {
  return (RESERVED_ROLE_NAMES as readonly string[]).includes(normalizeName(name));
}
