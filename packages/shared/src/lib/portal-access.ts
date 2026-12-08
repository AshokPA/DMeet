import { can, type MeResponse } from '@dmeet/contracts';

export const PORTAL_PAGES = ['meetings', 'insights', 'people', 'company', 'audit', 'platform', 'profile'] as const;
export type PortalPage = (typeof PORTAL_PAGES)[number];

/**
 * Which portal pages the signed-in user may open, from their role in the active company.
 * Only decides what the apps show: the API checks every request again.
 */
export function portalPages(me: MeResponse | null): Set<PortalPage> {
  const pages = new Set<PortalPage>(['profile']);
  if (!me) return pages;
  const p = me.permissions;
  const company = me.memberships.find((m) => m.orgId === me.activeOrgId)?.orgType === 'company';
  if (me.activeOrgId) pages.add('meetings');
  if (can(p, 'insights.view_own') || can(p, 'insights.view_all') || can(p, 'platform.view')) pages.add('insights');
  if (company && can(p, 'members.view')) pages.add('people');
  if (can(p, 'org.settings')) pages.add('company');
  if (company && can(p, 'audit.view')) pages.add('audit');
  if (can(p, 'platform.view')) pages.add('platform');
  return pages;
}
