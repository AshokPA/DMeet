import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { AlertTriangle, ArrowLeft, Download, Info, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { IncidentDto, SessionDetailDto } from '@dmeet/contracts';
import { useApi, useFormat, useRunAction, useSession } from '@dmeet/shared';
import { Badge, Button, buttonStyles, Card, Typography } from '@/components/ui';
import { PageHeader } from '../PortalLayout';
import { Field, QueryState, Table, td } from '../common';
import { HealthBadge } from './HealthBadge';
import { QualityChart } from './QualityChart';

export function SessionDetailPage({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  // Live sessions keep updating.
  const detail = useSession(sessionId);
  return (
    <div data-testid="session-detail">
      <Link to="/app/insights" className={buttonStyles({ variant: 'ghost', size: 'sm', className: '-ms-3 mb-2' })}>
        <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
        {t('insights.back')}
      </Link>
      <QueryState isPending={detail.isPending} error={detail.error} onRetry={() => void detail.refetch()}>
        {detail.data && <SessionDetail data={detail.data} />}
      </QueryState>
    </div>
  );
}

function SessionDetail({ data }: { data: SessionDetailDto }) {
  const { t } = useTranslation();
  const { api } = useApi();
  const run = useRunAction();
  const { dateTime, duration, time } = useFormat();
  const s = data.session;
  const names = useMemo(() => new Map(data.participants.map((p) => [p.id, p.displayName])), [data.participants]);

  const downloadCsv = () =>
    run(async () => {
      const csv = await api.attendanceCsv(s.id);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance-${s.code}-${s.startedAt.slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });

  return (
    <>
      <PageHeader
        title={s.title || s.code}
        subtitle={s.orgName ?? undefined}
        actions={
          <Button variant="outline" startIcon={Download} onClick={() => void downloadCsv()}>
            {t('insights.downloadCsv')}
          </Button>
        }
      />
      <Card className="grid grid-cols-2 gap-5 p-5 shadow-none sm:grid-cols-3 lg:grid-cols-6">
        <Field label={t('insights.started')}>{dateTime(s.startedAt)}</Field>
        <Field label={t('insights.duration')}>
          <span className="tabular-nums">{duration(s.durationSec)}</span> {s.live && <Badge tone="success">{t('insights.live')}</Badge>}
        </Field>
        <Field label={t('insights.total')}>
          <span className="tabular-nums" data-testid="total-participants">
            {s.totalParticipants}
          </span>
        </Field>
        <Field label={t('insights.peak')}>
          <span className="tabular-nums">{s.peakParticipants}</span>
        </Field>
        <Field label={t('insights.health')}>
          <HealthBadge score={s.healthScore} />
        </Field>
        <Field label={t('insights.endReasonLabel')}>{s.endReason ? t(`insights.endReason.${s.endReason}`) : '—'}</Field>
      </Card>

      <section className="mt-8 space-y-3">
        <Typography variant="h3">{t('insights.incidents')}</Typography>
        {data.incidents.length ? (
          <div className="grid gap-3" data-testid="incident-list">
            {data.incidents.map((i) => (
              <IncidentCard key={i.id} incident={i} names={names} />
            ))}
          </div>
        ) : (
          <Card className="p-5 shadow-none">
            <Typography variant="description">{t('insights.noIncidents')}</Typography>
          </Card>
        )}
      </section>

      <section className="mt-8 space-y-3">
        <Typography variant="h3">{t('insights.participants')}</Typography>
        <Table
          testId="participants-table"
          head={[
            t('members.name'),
            t('members.role'),
            t('insights.joined'),
            t('insights.time'),
            t('insights.leaveReasonLabel'),
            t('insights.rejoins'),
            t('insights.loss'),
            t('insights.rtt'),
          ]}
        >
          {data.participants.map((p) => (
            <tr key={p.id} data-testid="participant-insight-row">
              <td className={td}>
                <span className="font-medium" dir="auto">
                  {p.displayName}
                </span>
                {p.hadIncident && <AlertTriangle className="ms-1.5 inline size-4 text-warning" aria-label={t('insights.problems')} />}
              </td>
              <td className={td}>{t(`roles.${p.finalRole}`)}</td>
              <td className={td}>{p.firstJoinedAt ? time(p.firstJoinedAt) : '—'}</td>
              <td className={`${td} tabular-nums`}>{duration(p.durationSec)}</td>
              <td className={td}>{p.leaveReason ? t(`insights.leaveReason.${p.leaveReason}`) : '—'}</td>
              <td className={`${td} tabular-nums`}>{p.rejoinCount}</td>
              <td className={`${td} tabular-nums`}>{p.quality?.avgLossPct != null ? `${p.quality.avgLossPct}%` : '—'}</td>
              <td className={`${td} tabular-nums`}>{p.quality?.avgRttMs != null ? `${p.quality.avgRttMs} ms` : '—'}</td>
            </tr>
          ))}
        </Table>
      </section>

      <section className="mt-8 space-y-3">
        <Typography variant="h3">{t('insights.quality')}</Typography>
        <Card className="p-5 shadow-none">
          <QualityChart points={data.quality} names={names} />
          {data.truncated.quality && (
            <Typography variant="caption" className="mt-3 block" data-testid="quality-truncated">
              {t('insights.qualityTruncated')}
            </Typography>
          )}
        </Card>
      </section>

      <section className="mt-8 space-y-3">
        <Typography variant="h3">{t('insights.connections')}</Typography>
        <Table head={[t('insights.who'), t('insights.browser'), t('insights.network'), t('insights.joined'), t('insights.left')]}>
          {data.connections.map((c) => (
            <tr key={c.id}>
              <td className={td} dir="auto">
                {names.get(c.participantId) ?? '—'}
              </td>
              <td className={td}>{[c.browser, c.os, c.platform].filter(Boolean).join(' · ') || '—'}</td>
              <td className={td} dir="ltr">
                {[c.iceLocalType, c.iceProtocol].filter(Boolean).join(' / ') || '—'}
              </td>
              <td className={td}>{time(c.openedAt)}</td>
              <td className={td}>
                {c.closedAt ? time(c.closedAt) : '—'}
                {c.closeCode ? <span className="ms-1 font-mono text-xs text-fg-subtle">({c.closeCode})</span> : null}
              </td>
            </tr>
          ))}
        </Table>
      </section>

      <Timeline data={data} names={names} />
    </>
  );
}

function IncidentCard({ incident: i, names }: { incident: IncidentDto; names: Map<string, string> }) {
  const { t } = useTranslation();
  const { time } = useFormat();
  const Icon = i.severity === 'error' ? XCircle : i.severity === 'warning' ? AlertTriangle : Info;
  const tone = i.severity === 'error' ? 'text-danger' : i.severity === 'warning' ? 'text-warning' : 'text-fg-muted';
  const affected = i.affectedParticipantIds.map((id) => names.get(id) ?? id.slice(0, 6)).join(', ');
  return (
    <Card className="flex animate-enter gap-3 p-4 shadow-none" data-testid="incident-card" data-cause={i.cause}>
      <Icon className={`mt-0.5 size-5 shrink-0 ${tone}`} aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Typography variant="title">{t(`insights.incidentType.${i.type}`)}</Typography>
          <Typography variant="caption">
            {time(i.startedAt)}
            {i.endedAt && i.endedAt !== i.startedAt ? `–${time(i.endedAt)}` : ''}
          </Typography>
        </div>
        <Typography variant="body-sm">{t(`insights.cause.${i.cause}`)}</Typography>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {affected && (
            <Typography variant="caption" dir="auto">
              {t('insights.affected', { names: affected })}
            </Typography>
          )}
          {i.relatedParticipantId && (
            <Typography variant="caption" dir="auto">
              {t('insights.relatedTo', { name: names.get(i.relatedParticipantId) ?? '—' })}
            </Typography>
          )}
          <Typography variant="caption">{t('insights.confidence', { level: t(`insights.confidenceLevel.${i.confidence}`) })}</Typography>
        </div>
      </div>
    </Card>
  );
}

const TIMELINE_PAGE = 100;

/** The raw event log (event types are technical names, shown as data). */
function Timeline({ data, names }: { data: SessionDetailDto; names: Map<string, string> }) {
  const { t } = useTranslation();
  const { time } = useFormat();
  const [shown, setShown] = useState(TIMELINE_PAGE);
  const events = data.events.slice(0, shown);
  return (
    <section className="mt-8 space-y-3">
      <Typography variant="h3">{t('insights.timeline')}</Typography>
      <Table head={[t('insights.started'), t('insights.event'), t('insights.who')]}>
        {events.map((e) => (
          <tr key={e.id}>
            <td className={`${td} whitespace-nowrap tabular-nums`}>{time(e.at)}</td>
            <td className={td}>
              <code className={`text-xs ${e.severity === 'error' ? 'text-danger' : e.severity === 'warning' ? 'text-warning-soft-fg' : 'text-fg'}`} dir="ltr">
                {e.type}
              </code>
            </td>
            <td className={td} dir="auto">
              {e.participantId ? (names.get(e.participantId) ?? '—') : '—'}
              {e.targetParticipantId ? ` → ${names.get(e.targetParticipantId) ?? '—'}` : ''}
            </td>
          </tr>
        ))}
      </Table>
      {data.truncated.events && shown >= data.events.length && (
        <Typography variant="caption" className="block" data-testid="events-truncated">
          {t('insights.eventsTruncated', { count: data.events.length })}
        </Typography>
      )}
      {data.events.length > shown && (
        <Button variant="ghost" size="sm" onClick={() => setShown(shown + TIMELINE_PAGE)}>
          +{data.events.length - shown}
        </Button>
      )}
    </section>
  );
}
