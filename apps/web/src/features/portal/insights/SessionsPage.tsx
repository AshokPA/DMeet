import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useApi, useAuth, useCan } from '@dmeet/shared';
import { Switch } from '@/components/ui';
import { PageHeader } from '../PortalLayout';
import { QueryState } from '../common';
import { SessionsTable } from './SessionsTable';

export function SessionsPage() {
  const { t } = useTranslation();
  const { api } = useApi();
  const can = useCan();
  const orgId = useAuth((s) => s.me?.activeOrgId);
  const [all, setAll] = useState(false);
  const everyCompany = all && can('platform.view');
  const sessions = useQuery({ queryKey: ['sessions', { orgId, all: everyCompany }], queryFn: () => api.sessions({ all: everyCompany || undefined, limit: 100 }), refetchInterval: 15_000 });
  return (
    <div data-testid="insights-page">
      <PageHeader title={t('insights.title')} subtitle={t('insights.subtitle')} actions={can('platform.view') && <Switch label={t('insights.allCompanies')} checked={all} onCheckedChange={setAll} />} />
      <QueryState isPending={sessions.isPending} error={sessions.error} onRetry={() => void sessions.refetch()} empty={!sessions.data?.length} emptyText={t('insights.empty')}>
        <SessionsTable sessions={sessions.data ?? []} showCompany={everyCompany} />
      </QueryState>
    </div>
  );
}
