import { useState, type FormEvent } from 'react';
import { Crown, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth, useErrorMessage, useMembers, useNotifier, useTransferOwnership } from '@dmeet/shared';
import { Button, Card, Dialog, Select, TextField, Typography } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';

/** A company with nobody in the Super admin seat (after the migration): only DMeet support can restore one. */
export function OwnerlessBanner() {
  const { t } = useTranslation();
  return (
    <div role="status" className="mb-4 flex max-w-2xl items-start gap-3 rounded-2xl bg-warning/15 p-4 text-sm text-warning-soft-fg" data-testid="ownerless-banner">
      <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
      <span>{t('ownership.ownerless')}</span>
    </div>
  );
}

/** Shown only to the Super admin: hand the seat to an Admin. */
export function OwnerCard({ orgId, orgName }: { orgId: string; orgName: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Card className="space-y-3 p-5 shadow-none" data-testid="owner-card">
      <div className="flex items-center gap-2">
        <Crown className="size-5 text-accent" aria-hidden />
        <Typography variant="title">{t('ownership.title')}</Typography>
      </div>
      <Typography variant="description">{t('ownership.text', { org: orgName })}</Typography>
      <div>
        <Button variant="outline" onClick={() => setOpen(true)} data-testid="transfer-owner">
          {t('ownership.transfer')}
        </Button>
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('ownership.transferTitle')} description={t('ownership.transferText')}>
        {open && <TransferForm orgId={orgId} onClose={() => setOpen(false)} />}
      </Dialog>
    </Card>
  );
}

function TransferForm({ orgId, onClose }: { orgId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const me = useAuth((s) => s.me)!;
  // Admins are few: the first page of the directory holds them in any real company; search narrows it.
  const members = useMembers(orgId);
  const admins = members.items.filter((m) => m.status === 'active' && m.roleRef?.key === 'admin' && m.userId !== me.user.id);
  const [memberId, setMemberId] = useState('');
  const [password, setPassword] = useState('');
  const chosen = memberId || admins[0]?.id || '';
  const transfer = useTransferOwnership(orgId, {
    onSuccess: () => {
      notifier.success(t('ownership.transferred', { name: admins.find((a) => a.id === chosen)?.displayName ?? '' }));
      onClose();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (chosen && password) transfer.mutate({ memberId: chosen, password });
  };

  if (!members.isPending && !admins.length) return <Typography variant="description">{t('ownership.noAdmins')}</Typography>;
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Select
        label={t('ownership.to')}
        value={chosen}
        onValueChange={setMemberId}
        options={admins.map((a) => ({ value: a.id, label: `${a.displayName} (${a.email})` }))}
        data-testid="transfer-to"
      />
      <TextField
        label={t('ownership.password')}
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        data-testid="transfer-password"
      />
      {transfer.isError && <FormError>{errorMessage(transfer.error)}</FormError>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" variant="danger" loading={transfer.isPending} disabled={!chosen || !password} data-testid="transfer-confirm">
          {t('ownership.confirm')}
        </Button>
      </div>
    </form>
  );
}
