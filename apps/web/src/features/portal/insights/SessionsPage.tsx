import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth, useCan, useSessions } from '@dmeet/shared';
import { Switch } from '@/components/ui';
import { PageHeader } from '../PortalLayout';
import { LoadMore, QueryState } from '../common';
import { SessionsTable } from './SessionsTable';

export function SessionsPage() {
  const { t } = useTranslation();
  const can = useCan();
  const orgId = useAuth((s) => s.me?.activeOrgId);
  const [all, setAll] = useState(false);
  const everyCompany = all && can('platform.view');
  const sessions = useSessions({ orgId, all: everyCompany }, { refetchInterval: 15_000 });
  return (
    <div data-testid="insights-page">
      <PageHeader
        title={t('insights.title')}
        subtitle={t('insights.subtitle')}
        actions={can('platform.view') && <Switch label={t('insights.allCompanies')} checked={all} onCheckedChange={setAll} />}
      />
      <QueryState isPending={sessions.isPending} error={sessions.error} onRetry={() => void sessions.refetch()} empty={!sessions.items.length} emptyText={t('insights.empty')}>
        <SessionsTable sessions={sessions.items} showCompany={everyCompany} />
        <LoadMore query={sessions} />
      </QueryState>
    </div>
  );
}
