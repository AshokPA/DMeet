import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useApi, useAuth, useFormat } from '@dmeet/shared';
import { PageHeader } from '../PortalLayout';
import { QueryState, Table, td } from '../common';

/** Audit actions are technical names (e.g. member.role_changed), shown as data. */
export function AuditPage() {
  const { t } = useTranslation();
  const { api } = useApi();
  const { dateTime } = useFormat();
  const me = useAuth((s) => s.me)!;
  const orgId = me.activeOrgId!;
  const orgName = me.memberships.find((m) => m.orgId === orgId)?.orgName ?? '';
  const log = useQuery({ queryKey: ['audit', orgId], queryFn: () => api.auditLog(orgId, 200) });
  return (
    <div data-testid="audit-page">
      <PageHeader title={t('audit.title')} subtitle={t('audit.subtitle', { org: orgName })} />
      <QueryState isPending={log.isPending} error={log.error} onRetry={() => void log.refetch()} empty={!log.data?.length} emptyText={t('audit.empty')}>
        <Table testId="audit-table" head={[t('audit.when'), t('audit.who'), t('audit.action'), t('audit.target')]}>
          {log.data?.map((e) => (
            <tr key={e.id}>
              <td className={`${td} whitespace-nowrap`}>{dateTime(e.at)}</td>
              <td className={td} dir="auto">
                {e.actorName ?? t('audit.system')}
              </td>
              <td className={td}>
                <code className="text-xs" dir="ltr">
                  {e.action}
                </code>
              </td>
              <td className={td}>
                <span className="font-mono text-xs text-fg-muted" dir="ltr">
                  {e.targetType ? `${e.targetType}:${e.targetId?.slice(0, 8) ?? ''}` : '—'}
                </span>
              </td>
            </tr>
          ))}
        </Table>
      </QueryState>
    </div>
  );
}
