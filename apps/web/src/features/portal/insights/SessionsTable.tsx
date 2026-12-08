import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { SessionSummaryDto } from '@dmeet/contracts';
import { useFormat } from '@dmeet/shared';
import { Badge } from '@/components/ui';
import { Table, td } from '../common';
import { HealthBadge } from './HealthBadge';

export function SessionsTable({ sessions, showCompany = false }: { sessions: SessionSummaryDto[]; showCompany?: boolean }) {
  const { t } = useTranslation();
  const { dateTime, duration } = useFormat();
  const head = [
    t('insights.meeting'),
    ...(showCompany ? [t('portal.company')] : []),
    t('insights.started'),
    t('insights.duration'),
    t('insights.people'),
    t('insights.health'),
    t('insights.problems'),
  ];
  return (
    <Table head={head} testId="sessions-table">
      {sessions.map((s) => (
        <tr key={s.id} className="hover:bg-surface-muted" data-testid="session-row">
          <td className={td}>
            <Link to="/app/insights/$sessionId" params={{ sessionId: s.id }} className="font-medium text-fg hover:underline" dir="auto">
              {s.title || s.code}
            </Link>
            {s.live && (
              <Badge tone="success" className="ms-2">
                {t('insights.live')}
              </Badge>
            )}
          </td>
          {showCompany && (
            <td className={td} dir="auto">
              {s.orgName ?? '—'}
            </td>
          )}
          <td className={td}>{dateTime(s.startedAt)}</td>
          <td className={`${td} tabular-nums`}>{duration(s.durationSec)}</td>
          <td className={`${td} tabular-nums`}>{s.totalParticipants}</td>
          <td className={td}>
            <HealthBadge score={s.healthScore} />
          </td>
          <td className={`${td} tabular-nums`}>{s.incidentCount ? <Badge tone="warning">{s.incidentCount}</Badge> : '0'}</td>
        </tr>
      ))}
    </Table>
  );
}
