import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { permissionAreas, type CompanyPermission, type RoleDto } from '@dmeet/contracts';
import { roleLabel, useAuth, useCreateRole, useErrorMessage, useNotifier, useUpdateRole } from '@dmeet/shared';
import { Button, Dialog, Switch, TextArea, TextField, Tooltip, Typography } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';

export interface RoleDialogProps {
  open: boolean;
  /** Edit this role; null creates a new one. */
  role: RoleDto | null;
  orgId: string;
  onClose: () => void;
}

/** Create or edit a role: a name, a description and one switch per permission, grouped by area. */
export function RoleDialog({ open, role, orgId, onClose }: RoleDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={role ? t('rolesPage.editTitle') : t('rolesPage.createTitle')}
      description={role?.key === 'employee' ? t('rolesPage.employeeText') : t('rolesPage.dialogText')}
      className="max-h-[90dvh] max-w-xl overflow-y-auto"
    >
      {open && <RoleForm role={role} orgId={orgId} onClose={onClose} />}
    </Dialog>
  );
}

function RoleForm({ role, orgId, onClose }: Omit<RoleDialogProps, 'open'>) {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const me = useAuth((s) => s.me)!;
  const builtIn = !!role?.key;
  const [name, setName] = useState(role ? roleLabel(role, t) : '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [permissions, setPermissions] = useState<CompanyPermission[]>(role?.permissions ?? []);
  const [nameError, setNameError] = useState('');
  const done = (message: string) => {
    notifier.success(message);
    onClose();
  };
  const create = useCreateRole(orgId, { onSuccess: () => done(t('rolesPage.created')) });
  const update = useUpdateRole(orgId, { onSuccess: () => done(t('rolesPage.saved')) });
  const save = role ? update : create;
  // The API refuses permissions you don't hold; the switch shows why before you try.
  const mayGive = (p: CompanyPermission) => me.isOwner || me.permissions.includes(p);
  const toggle = (p: CompanyPermission, on: boolean) => setPermissions((list) => (on ? [...list, p] : list.filter((x) => x !== p)));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!builtIn && !name.trim()) {
      setNameError(t('rolesPage.nameRequired'));
      return;
    }
    setNameError('');
    if (role) {
      update.mutate({
        roleId: role.id,
        body: builtIn ? { permissions, updatedAt: role.updatedAt } : { name: name.trim(), description: description.trim() || null, permissions, updatedAt: role.updatedAt },
      });
    } else {
      create.mutate({ name: name.trim(), description: description.trim() || undefined, permissions });
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate data-testid="role-dialog">
      <div className="space-y-4">
        <TextField
          label={t('rolesPage.name')}
          placeholder={t('rolesPage.namePlaceholder')}
          value={name}
          maxLength={40}
          disabled={builtIn}
          onChange={(e) => setName(e.target.value)}
          error={nameError}
          autoFocus={!builtIn}
          dir="auto"
          data-testid="role-name"
        />
        {!builtIn && <TextArea label={t('rolesPage.description')} value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} rows={2} />}
      </div>
      {permissionAreas().map(({ area, permissions: list }) => (
        <section key={area} className="space-y-3" aria-labelledby={`area-${area}`}>
          <Typography id={`area-${area}`} variant="overline" className="block">
            {t(`permissionAreas.${area}`)}
          </Typography>
          <div className="space-y-3 rounded-2xl border border-border p-4">
            {list.map((p) => {
              const row = (
                <Switch
                  label={t(`permissions.${p}.label`)}
                  description={t(`permissions.${p}.hint`)}
                  checked={permissions.includes(p)}
                  disabled={!mayGive(p)}
                  onCheckedChange={(on) => toggle(p, on)}
                  className="w-full"
                  data-testid={`role-perm-${p}`}
                />
              );
              return mayGive(p) ? (
                <div key={p}>{row}</div>
              ) : (
                <Tooltip key={p} content={t('rolesPage.notYours')} className="flex w-full">
                  {row}
                </Tooltip>
              );
            })}
          </div>
        </section>
      ))}
      {save.isError && <FormError>{errorMessage(save.error)}</FormError>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending} data-testid="role-save">
          {role ? t('rolesPage.save') : t('rolesPage.create')}
        </Button>
      </div>
    </form>
  );
}
