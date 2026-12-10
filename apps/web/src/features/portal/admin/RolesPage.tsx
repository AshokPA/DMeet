import { useState } from 'react';
import { Lock, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { COMPANY_PERMISSIONS, isSubset, type RoleDto } from '@dmeet/contracts';
import { roleLabel, useAuth, useDeleteRole, useErrorMessage, useNotifier, useRoles } from '@dmeet/shared';
import { Badge, Button, Card, Dialog, IconButton, Select, Typography } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';
import { PageHeader } from '../PortalLayout';
import { QueryState } from '../common';
import { RoleDialog } from './RoleDialog';

/** /app/roles: the company's roles. Admin is fixed, Employee's permissions can change, custom roles are the company's own. */
export function RolesPage() {
  const { t } = useTranslation();
  const me = useAuth((s) => s.me)!;
  const orgId = me.activeOrgId!;
  const orgName = me.memberships.find((m) => m.orgId === orgId)?.orgName ?? '';
  const roles = useRoles(orgId);
  const [editing, setEditing] = useState<RoleDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<RoleDto | null>(null);

  return (
    <div data-testid="roles-page">
      <PageHeader
        title={t('rolesPage.title')}
        subtitle={t('rolesPage.subtitle', { org: orgName })}
        actions={
          <Button startIcon={Plus} onClick={() => setEditing('new')} data-testid="role-new">
            {t('rolesPage.newRole')}
          </Button>
        }
      />
      <QueryState isPending={roles.isPending} error={roles.error} onRetry={() => void roles.refetch()}>
        <div className="grid gap-3 md:grid-cols-2">
          {roles.data?.map((r, i) => (
            <RoleCard key={r.id} role={r} index={i} onEdit={() => setEditing(r)} onDelete={() => setDeleting(r)} />
          ))}
        </div>
      </QueryState>
      <RoleDialog open={!!editing} role={editing === 'new' ? null : editing} orgId={orgId} onClose={() => setEditing(null)} />
      <DeleteRoleDialog role={deleting} roles={roles.data ?? []} orgId={orgId} onClose={() => setDeleting(null)} />
    </div>
  );
}

function RoleCard({ role: r, index, onEdit, onDelete }: { role: RoleDto; index: number; onEdit: () => void; onDelete: () => void }) {
  const { t } = useTranslation();
  const name = roleLabel(r, t);
  const description = r.key === 'admin' ? t('rolesPage.locked') : r.key === 'employee' ? t('rolesPage.employeeText') : r.description || t('rolesPage.noDescription');
  return (
    <Card
      className="lift flex animate-enter flex-col gap-3 p-4 shadow-none"
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
      data-testid="role-card"
      data-role-key={r.key ?? 'custom'}
      data-role-name={r.name}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Typography variant="title" truncate dir="auto">
              {name}
            </Typography>
            {r.builtIn && <Badge tone="primary">{t('rolesPage.builtIn')}</Badge>}
            <Badge title={t('rolesPage.memberCount', { count: r.memberCount })}>
              <Users aria-hidden />
              <span className="sr-only">{t('rolesPage.memberCount', { count: r.memberCount })}</span>
              <span aria-hidden>{r.memberCount}</span>
            </Badge>
          </div>
          <Typography variant="description" className="line-clamp-2" dir="auto">
            {description}
          </Typography>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {r.key === 'admin' && <IconButton icon={Lock} label={t('rolesPage.locked')} size="sm" disabled data-testid="role-locked" />}
          {r.editable && <IconButton icon={Pencil} label={t('rolesPage.edit', { name })} size="sm" onClick={onEdit} data-testid="role-edit" />}
          {r.deletable && <IconButton icon={Trash2} label={t('rolesPage.delete', { name })} size="sm" onClick={onDelete} data-testid="role-delete" />}
        </div>
      </div>
      <Typography variant="caption">{t('rolesPage.permissionCount', { count: r.permissions.length, total: COMPANY_PERMISSIONS.length })}</Typography>
    </Card>
  );
}

/** Delete a custom role; if people hold it, pick the role they move to. */
function DeleteRoleDialog({ role, roles, orgId, onClose }: { role: RoleDto | null; roles: RoleDto[]; orgId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const me = useAuth((s) => s.me)!;
  const [moveTo, setMoveTo] = useState('');
  const remove = useDeleteRole(orgId, {
    onSuccess: () => {
      notifier.success(t('rolesPage.deleted'));
      close();
    },
  });
  const close = () => {
    setMoveTo('');
    remove.reset();
    onClose();
  };
  // Only roles the viewer could give (the API checks again).
  const targets = roles.filter((r) => r.id !== role?.id && (me.isOwner || isSubset(r.permissions, me.permissions)));
  const inUse = !!role?.memberCount;
  const target = moveTo || targets.find((r) => r.key === 'employee')?.id || targets[0]?.id || '';

  return (
    <Dialog
      open={!!role}
      onClose={close}
      title={t('rolesPage.deleteTitle', { name: role ? roleLabel(role, t) : '' })}
      description={inUse ? t('rolesPage.deleteInUse', { count: role?.memberCount ?? 0 }) : t('rolesPage.deleteText')}
    >
      {role && (
        <div className="space-y-4">
          {inUse && (
            <Select
              label={t('rolesPage.moveTo')}
              value={target}
              onValueChange={setMoveTo}
              options={targets.map((r) => ({ value: r.id, label: roleLabel(r, t) }))}
              data-testid="role-reassign"
            />
          )}
          {remove.isError && <FormError>{errorMessage(remove.error)}</FormError>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              disabled={inUse && !target}
              onClick={() => remove.mutate({ roleId: role.id, reassignTo: inUse ? target : undefined })}
              data-testid="role-delete-confirm"
            >
              {t('rolesPage.confirmDelete')}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
