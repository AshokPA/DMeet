import { Activity, Building2, KeyRound, ScrollText, ShieldCheck, UserRound, Users, Video, type LucideIcon } from 'lucide-react';
import type { PortalPage } from '@dmeet/shared';

export interface NavItem {
  page: PortalPage;
  to: '/app/meetings' | '/app/insights' | '/app/people' | '/app/roles' | '/app/company' | '/app/audit' | '/app/platform' | '/app/profile';
  icon: LucideIcon;
}

/** Sidebar order (Chat will go after Meetings). Which ones show depends on the role (portalPages). */
export const NAV: NavItem[] = [
  { page: 'meetings', to: '/app/meetings', icon: Video },
  { page: 'insights', to: '/app/insights', icon: Activity },
  { page: 'people', to: '/app/people', icon: Users },
  { page: 'roles', to: '/app/roles', icon: KeyRound },
  { page: 'company', to: '/app/company', icon: Building2 },
  { page: 'audit', to: '/app/audit', icon: ScrollText },
  { page: 'platform', to: '/app/platform', icon: ShieldCheck },
  { page: 'profile', to: '/app/profile', icon: UserRound },
];
