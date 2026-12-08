import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PLATFORM_MEETING_DEFAULTS, type MeetingSettingsPatch } from '@dmeet/contracts';
import { useApi, useAuth, useErrorMessage, useNotifier } from '@dmeet/shared';
import { Button, Card, TextField, Typography } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';
import { PageHeader } from '../PortalLayout';
import { QueryState } from '../common';
import { MeetingOptionsForm } from '../meetings/MeetingOptionsForm';

export function CompanyPage() {
  const me = useAuth((s) => s.me)!;
  const active = me.memberships.find((m) => m.orgId === me.activeOrgId);
  return active?.orgType === 'company' ? <CompanySettings orgId={active.orgId} /> : <CreateCompany />;
}

function CompanySettings({ orgId }: { orgId: string }) {
  const { t } = useTranslation();
  const { api, reloadMe } = useApi();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const org = useQuery({ queryKey: ['org', orgId], queryFn: () => api.org(orgId) });
  const [name, setName] = useState('');
  const [defaults, setDefaults] = useState<MeetingSettingsPatch>({});
  useEffect(() => {
    if (org.data) {
      setName(org.data.name);
      setDefaults(org.data.meetingDefaults);
    }
  }, [org.data]);
  const save = useMutation({
    mutationFn: () => api.updateOrg(orgId, { name: name.trim(), meetingDefaults: defaults }),
    onSuccess: (saved) => {
      queryClient.setQueryData(['org', orgId], saved);
      notifier.success(t('portal.saved'));
      void reloadMe();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <div data-testid="company-page">
      <PageHeader title={t('company.title')} subtitle={t('company.subtitle', { org: org.data?.name ?? '' })} />
      <QueryState isPending={org.isPending} error={org.error} onRetry={() => void org.refetch()}>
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
      </QueryState>
    </div>
  );
}

function CreateCompany() {
  const { t } = useTranslation();
  const { api } = useApi();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: () => api.createOrg(name.trim()),
    onSuccess: () => {
      notifier.success(t('company.created'));
      void queryClient.invalidateQueries();
    },
  });
  return (
    <div data-testid="create-company">
      <PageHeader title={t('company.createTitle')} subtitle={t('company.createText')} />
      <Card className="max-w-lg space-y-4 p-5 shadow-none">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim().length >= 2) create.mutate();
          }}
        >
          <TextField label={t('company.name')} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} data-testid="new-company-name" />
          {create.isError && <FormError>{errorMessage(create.error)}</FormError>}
          <Button type="submit" loading={create.isPending} disabled={name.trim().length < 2} data-testid="create-company-submit">
            {t('company.create')}
          </Button>
        </form>
      </Card>
    </div>
  );
}
