import { useState, type FormEvent } from 'react';
import { Building2, Check, Copy, RotateCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PlatformOrgDto } from '@dmeet/contracts';
import { useCreateCompany, useErrorMessage, useNotifier, useRevokeOwnerInvitation, useSendOwnerInvitation } from '@dmeet/shared';
import { Button, Dialog, TextField } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';
import { useCopy } from '@/hooks/use-copy';

/** The Super admin link, shown once: staff copy it (email sending isn't set up yet). */
function OwnerLink({ link, onClose }: { link: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { copy, copied } = useCopy();
  return (
    <div className="space-y-3">
      <TextField
        label={t('platform.linkLabel')}
        value={link}
        readOnly
        dir="ltr"
        onFocus={(e) => e.target.select()}
        hint={t('platform.linkCaption')}
        data-testid="platform-invite-link"
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.close')}
        </Button>
        <Button startIcon={copied ? Check : Copy} onClick={() => void copy(link)}>
          {copied ? t('common.copied') : t('members.copyInviteLink')}
        </Button>
      </div>
    </div>
  );
}

/** DMeet staff: a new company (name and its Super admin's email), then its invitation link. */
export function NewCompanyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const create = useCreateCompany({ onSuccess: () => notifier.success(t('platform.created')) });
  const close = () => {
    onClose();
    setName('');
    setEmail('');
    create.reset();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length >= 2 && email.trim()) create.mutate({ name: name.trim(), ownerEmail: email.trim().toLowerCase() });
  };

  return (
    <Dialog open={open} onClose={close} title={t('platform.newCompany')} description={t('platform.newCompanyText')}>
      {create.data?.link ? (
        <OwnerLink link={create.data.link} onClose={close} />
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <TextField label={t('company.name')} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} dir="auto" autoFocus data-testid="platform-company-name" />
          <TextField
            label={t('platform.ownerEmail')}
            type="email"
            value={email}
            maxLength={254}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('auth.emailPlaceholder')}
            dir="ltr"
            data-testid="platform-owner-email"
          />
          {create.isError && <FormError>{errorMessage(create.error)}</FormError>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" startIcon={Building2} loading={create.isPending} disabled={name.trim().length < 2 || !email.trim()} data-testid="platform-create-submit">
              {t('platform.create')}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

/** A new Super admin link for a company nobody has joined yet (the email may change), or withdraw it. */
export function OwnerInviteDialog({ org, onClose }: { org: PlatformOrgDto | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open={!!org} onClose={onClose} title={t('platform.resendOwner')} description={t('platform.resendOwnerText')}>
      {org && <OwnerInviteForm key={org.id} org={org} onClose={onClose} />}
    </Dialog>
  );
}

function OwnerInviteForm({ org, onClose }: { org: PlatformOrgDto; onClose: () => void }) {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const [email, setEmail] = useState(org.ownerInvitation?.email ?? '');
  const send = useSendOwnerInvitation({ onSuccess: () => notifier.success(t('platform.sent')) });
  const withdraw = useRevokeOwnerInvitation({
    onSuccess: () => {
      notifier.success(t('platform.withdrawn'));
      onClose();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (email.trim()) send.mutate({ orgId: org.id, email: email.trim().toLowerCase() });
  };

  if (send.data) return <OwnerLink link={send.data.link} onClose={onClose} />;
  const failed = send.error ?? withdraw.error;
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <TextField
        label={t('platform.ownerEmail')}
        type="email"
        value={email}
        maxLength={254}
        onChange={(e) => setEmail(e.target.value)}
        dir="ltr"
        autoFocus
        data-testid="platform-resend-email"
      />
      {failed && <FormError>{errorMessage(failed)}</FormError>}
      <div className="flex flex-wrap justify-end gap-2">
        {org.ownerInvitation && (
          <Button variant="danger-soft" loading={withdraw.isPending} onClick={() => withdraw.mutate(org.id)} className="me-auto" data-testid="platform-withdraw-owner">
            {t('platform.withdraw')}
          </Button>
        )}
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" startIcon={RotateCw} loading={send.isPending} disabled={!email.trim()} data-testid="platform-resend-submit">
          {t('platform.send')}
        </Button>
      </div>
    </form>
  );
}
