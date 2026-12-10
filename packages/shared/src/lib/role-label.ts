import type { RoleRefDto } from '@dmeet/contracts';

/** The i18n key for a built-in role's name. Custom roles show the name the company gave them. */
export const BUILT_IN_ROLE_LABELS = { admin: 'roles.admin', employee: 'roles.employee' } as const;

type RoleLabelKey = (typeof BUILT_IN_ROLE_LABELS)[keyof typeof BUILT_IN_ROLE_LABELS] | 'roles.owner';
type Translate = (key: RoleLabelKey) => string;

/**
 * A role's name for people: built-in roles (Admin, Employee) are translated from their key, custom
 * ones keep their own name. `t` is the app's translate function.
 */
export function roleLabel(role: Pick<RoleRefDto, 'key' | 'name'> | null | undefined, t: Translate): string {
  if (!role) return '';
  const key = role.key as keyof typeof BUILT_IN_ROLE_LABELS | null;
  return key && key in BUILT_IN_ROLE_LABELS ? t(BUILT_IN_ROLE_LABELS[key]) : role.name;
}

/**
 * What to show for someone's place in a company: "Super admin" for the seat holder, else their role.
 * Empty for a personal workspace (there are no roles there).
 */
export function membershipLabel(m: { orgType: 'personal' | 'company'; isOwner: boolean; roleRef: Pick<RoleRefDto, 'key' | 'name'> | null }, t: Translate): string {
  if (m.orgType === 'personal') return '';
  return m.isOwner ? t('roles.owner') : roleLabel(m.roleRef, t);
}
