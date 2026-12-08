import { Activity, Building2, ScrollText, ShieldCheck, UserRound, Users, Video, type LucideIcon } from 'lucide-react';
import type { PortalPage } from '@dmeet/shared';

export interface NavItem {
  page: PortalPage;
  to: '/app/meetings' | '/app/insights' | '/app/people' | '/app/company' | '/app/audit' | '/app/platform' | '/app/profile';
  icon: LucideIcon;
}

/** Sidebar order. Which ones show depends on the role (portalPages). */
export const NAV: NavItem[] = [
  { page: 'meetings', to: '/app/meetings', icon: Video },
  { page: 'insights', to: '/app/insights', icon: Activity },
  { page: 'people', to: '/app/people', icon: Users },
  { page: 'company', to: '/app/company', icon: Building2 },
  { page: 'audit', to: '/app/audit', icon: ScrollText },
  { page: 'platform', to: '/app/platform', icon: ShieldCheck },
  { page: 'profile', to: '/app/profile', icon: UserRound },
];
