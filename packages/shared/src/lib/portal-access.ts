import { can, type MeResponse } from '@dmeet/contracts';

/**
 * Portal pages, in sidebar order. A `chat` page will go after `meetings` when chat exists (it is not
 * listed before then, so no empty tab ships); its company-wide permissions join PERMISSIONS under a
 * "chat" area, and this function shows it from them like any other page.
 */
export const PORTAL_PAGES = ['meetings', 'insights', 'people', 'roles', 'company', 'audit', 'platform', 'profile'] as const;
export type PortalPage = (typeof PORTAL_PAGES)[number];

/**
 * Which portal pages the signed-in user may open, from their permissions in the active company.
 * Only decides what the apps show: the API checks every request again.
 */
export function portalPages(me: MeResponse | null): Set<PortalPage> {
  const pages = new Set<PortalPage>(['profile']);
  if (!me) return pages;
  const p = me.permissions;
  const company = me.memberships.find((m) => m.orgId === me.activeOrgId)?.orgType === 'company';
  // Everyone has meetings: their own, co-hosted and invited ones, and their personal room.
  pages.add('meetings');
  if (can(p, 'insights.view_own') || can(p, 'insights.view_all') || can(p, 'platform.view')) pages.add('insights');
  if (company && (can(p, 'members.view') || can(p, 'members.manage'))) pages.add('people');
  if (company && can(p, 'roles.manage')) pages.add('roles');
  if (can(p, 'org.settings')) pages.add('company');
  if (company && can(p, 'audit.view')) pages.add('audit');
  if (can(p, 'platform.view')) pages.add('platform');
  return pages;
}
