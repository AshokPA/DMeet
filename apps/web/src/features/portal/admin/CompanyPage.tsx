import { useEffect, useState, type FormEvent } from 'react';
import { Building2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PLATFORM_MEETING_DEFAULTS, type MeetingSettingsPatch } from '@dmeet/contracts';
import { useAuth, useErrorMessage, useIsOwner, useNotifier, useOrg, useUpdateOrg } from '@dmeet/shared';
import { Button, Card, TextField, Typography } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';
import { PageHeader } from '../PortalLayout';
import { QueryState } from '../common';
import { MeetingOptionsForm } from '@/features/meeting-setup/MeetingOptionsForm';
import { OwnerCard, OwnerlessBanner } from './CompanyAdminCards';

export function CompanyPage() {
  const me = useAuth((s) => s.me)!;
  const active = me.memberships.find((m) => m.orgId === me.activeOrgId);
  return active?.orgType === 'company' ? <CompanySettings orgId={active.orgId} /> : <InviteOnlyCompany />;
}

function CompanySettings({ orgId }: { orgId: string }) {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const org = useOrg(orgId);
  const isOwner = useIsOwner();
  const [name, setName] = useState('');
  const [defaults, setDefaults] = useState<MeetingSettingsPatch>({});
  useEffect(() => {
    if (org.data) {
      setName(org.data.name);
      setDefaults(org.data.meetingDefaults);
    }
  }, [org.data]);
  const save = useUpdateOrg(orgId, { onSuccess: () => notifier.success(t('portal.saved')) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ name: name.trim(), meetingDefaults: defaults });
  };

  return (
    <div data-testid="company-page">
      <PageHeader title={t('company.title')} subtitle={t('company.subtitle', { org: org.data?.name ?? '' })} />
      <QueryState isPending={org.isPending} error={org.error} onRetry={() => void org.refetch()}>
        {org.data?.ownerless && <OwnerlessBanner />}
        <form onSubmit={submit} className="grid max-w-2xl gap-4">
          <Card className="p-5 shadow-none">
            <TextField label={t('company.name')} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} data-testid="company-name" />
          </Card>
          <Card className="space-y-4 p-5 shadow-none">
            <div className="space-y-1">
              <Typography variant="title">{t('company.defaults')}</Typography>
              <Typography variant="caption" className="block">
                {t('company.defaultsText')}
              </Typography>
            </div>
            <MeetingOptionsForm value={defaults} base={PLATFORM_MEETING_DEFAULTS} onChange={setDefaults} />
          </Card>
          {save.isError && <FormError>{errorMessage(save.error)}</FormError>}
          <div>
            <Button type="submit" loading={save.isPending} disabled={name.trim().length < 2} data-testid="company-save">
              {t('portal.save')}
            </Button>
          </div>
        </form>
        {isOwner && (
          <div className="mt-6 grid max-w-2xl gap-4">
            <OwnerCard orgId={orgId} orgName={org.data?.name ?? ''} />
          </div>
        )}
      </QueryState>
    </div>
  );
}

/** A personal workspace: companies are set up by DMeet staff, and people join them by invitation. */
function InviteOnlyCompany() {
  const { t } = useTranslation();
  return (
    <div data-testid="company-invite-only">
      <PageHeader title={t('company.inviteOnly.title')} />
      <Card className="flex max-w-lg animate-enter items-start gap-4 p-5 shadow-none">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary-soft-fg">
          <Building2 className="size-5" aria-hidden />
        </span>
        <Typography variant="description">{t('company.inviteOnly.text')}</Typography>
      </Card>
    </div>
  );
}
