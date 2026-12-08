/**
 * Roles and what each one may do. The API checks these on every request; the apps use the same
 * table only to decide which pages and buttons to show.
 */

/** A person's role inside one company (organization). */
export const ORG_ROLES = ['owner', 'admin', 'member', 'guest'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

/** DMeet staff role, across every company. */
export const PLATFORM_ROLES = ['none', 'superadmin'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const PERMISSIONS = [
  /** See and use the Meetings pages; create instant and scheduled meetings. */
  'meetings.create',
  /** Edit or cancel any meeting of the company, not only your own. */
  'meetings.manage_all',
  /** Insights for meetings you organize or co-host. */
  'insights.view_own',
  /** Insights for every session of the company. */
  'insights.view_all',
  /** See the company's people directory. */
  'members.view',
  /** Invite people, change roles, deactivate members. */
  'members.manage',
  /** Change the company name and meeting policy. */
  'org.settings',
  /** Read the company's audit log. */
  'audit.view',
  /** DMeet staff: every company and every session, including meetings without a company. */
  'platform.view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const BY_ORG_ROLE: Record<OrgRole, readonly Permission[]> = {
  owner: ['meetings.create', 'meetings.manage_all', 'insights.view_own', 'insights.view_all', 'members.view', 'members.manage', 'org.settings', 'audit.view'],
  admin: ['meetings.create', 'meetings.manage_all', 'insights.view_own', 'insights.view_all', 'members.view', 'members.manage', 'org.settings', 'audit.view'],
  member: ['meetings.create', 'insights.view_own', 'members.view'],
  guest: [],
};

export function permissionsFor(orgRole: OrgRole | null, platformRole: PlatformRole = 'none'): Permission[] {
  const set = new Set<Permission>(orgRole ? BY_ORG_ROLE[orgRole] : []);
  if (platformRole === 'superadmin') set.add('platform.view');
  return [...set];
}

export function can(permissions: readonly Permission[], permission: Permission): boolean {
  return permissions.includes(permission);
}

/** Who may give which role: owners give any role, admins can't create or change owners. */
export function canAssignRole(actor: OrgRole, target: OrgRole, newRole: OrgRole): boolean {
  if (actor === 'owner') return true;
  if (actor === 'admin') return target !== 'owner' && newRole !== 'owner';
  return false;
}
