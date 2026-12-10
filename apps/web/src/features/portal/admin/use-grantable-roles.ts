import { canGrantRole, type RoleDto } from '@dmeet/contracts';
import { useAuth, useRoles } from '@dmeet/shared';

/** The roles the signed-in person may give someone who now holds `current` (the API checks again). */
export function useGrantableRoles(current: RoleDto | null | undefined, target: { userId: string | null; isOwner: boolean }): RoleDto[] {
  const me = useAuth((s) => s.me)!;
  const roles = useRoles(me.activeOrgId, { enabled: me.permissions.includes('members.manage') });
  return (roles.data ?? []).filter((r) =>
    canGrantRole({
      actorIsOwner: me.isOwner,
      actorPermissions: me.permissions,
      targetIsOwner: target.isOwner,
      targetIsSelf: target.userId === me.user.id,
      currentRolePermissions: current?.permissions ?? [],
      newRolePermissions: r.permissions,
    }),
  );
}
