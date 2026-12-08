import { useTranslation } from 'react-i18next';
import { useFormat, usePlatformOrgs, useSessions } from '@dmeet/shared';
import { Typography } from '@/components/ui';
import { PageHeader } from '../PortalLayout';
import { LoadMore, QueryState, Table, td } from '../common';
import { SessionsTable } from '../insights/SessionsTable';

export function PlatformPage() {
  const { t } = useTranslation();
  const { date } = useFormat();
  const orgs = usePlatformOrgs();
  const sessions = useSessions({ all: true });
  return (
    <div data-testid="platform-page">
      <PageHeader title={t('platform.title')} subtitle={t('platform.subtitle')} />
      <section className="space-y-3">
        <Typography variant="h3">{t('platform.companies')}</Typography>
        <QueryState isPending={orgs.isPending} error={orgs.error} onRetry={() => void orgs.refetch()}>
          <Table head={[t('company.name'), t('platform.type'), t('platform.members'), t('platform.meetings'), t('platform.created')]}>
            {orgs.items.map((o) => (
              <tr key={o.id}>
                <td className={`${td} font-medium`} dir="auto">
                  {o.name}
                </td>
                <td className={td}>{t(`platform.typeValue.${o.type}`)}</td>
                <td className={`${td} tabular-nums`}>{o.memberCount}</td>
                <td className={`${td} tabular-nums`}>{o.meetingCount}</td>
                <td className={td}>{date(o.createdAt)}</td>
              </tr>
            ))}
          </Table>
          <LoadMore query={orgs} />
        </QueryState>
      </section>
      <section className="mt-8 space-y-3">
        <Typography variant="h3">{t('platform.sessions')}</Typography>
        <QueryState isPending={sessions.isPending} error={sessions.error} empty={!sessions.items.length} emptyText={t('insights.empty')}>
          <SessionsTable sessions={sessions.items} showCompany />
          <LoadMore query={sessions} />
        </QueryState>
      </section>
    </div>
  );
}
