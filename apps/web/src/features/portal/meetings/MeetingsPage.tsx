import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { CalendarClock, CalendarPlus, Clock, Link2, Settings2, Video } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { MeetingDto } from '@dmeet/contracts';
import { useAuth, useCan, useFormat, useMeetings, useNotifier, useRunAction, useStartInstantMeeting, type MeetingScope } from '@dmeet/shared';
import { Badge, Button, buttonStyles, Card, IconButton, SegmentedControl, Switch, Typography } from '@/components/ui';
import { useCopy } from '@/hooks/use-copy';
import { shareLink } from '@/lib/links';
import { PageHeader } from '../PortalLayout';
import { LoadMore, QueryState } from '../common';
import { LazyMeetingSetupDialog } from '@/features/meeting-setup/LazyMeetingSetupDialog';
import type { MeetingSetupMode } from '@/features/meeting-setup/MeetingSetupDialog';
import { MeetingDialog } from './MeetingDialog';
import { PersonalRoomCard } from './PersonalRoomCard';
import { MeetingStatusBadge } from './MeetingStatusBadge';

export function MeetingsPage() {
  const { t } = useTranslation();
  const can = useCan();
  const navigate = useNavigate();
  const run = useRunAction();
  const [scope, setScope] = useState<MeetingScope>('upcoming');
  const [wholeCompany, setWholeCompany] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [setup, setSetup] = useState<MeetingSetupMode | null>(null);
  // The whole-company view is for a company; "My meetings" already spans every workspace.
  const inCompany = useAuth((s) => s.me?.memberships.some((m) => m.orgId === s.me?.activeOrgId && m.orgType === 'company') ?? false);
  const mayViewAll = inCompany && can('meetings.manage_all');
  const all = wholeCompany && mayViewAll;
  const meetings = useMeetings(scope, all ? 'company' : 'mine');
  const instant = useStartInstantMeeting({ onSuccess: (m) => void navigate({ to: '/$meetingId', params: { meetingId: m.code } }) });

  return (
    <div data-testid="meetings-page">
      <PageHeader
        title={t('meetings.title')}
        subtitle={t('meetings.subtitle')}
        actions={
          can('meetings.create') && (
            <>
              <Button startIcon={Video} loading={instant.isPending} onClick={() => void run(() => instant.mutateAsync({}))} data-testid="start-instant">
                {t('meetings.startInstant')}
              </Button>
              <IconButton icon={Settings2} label={t('meetings.instantOptions')} variant="outline" onClick={() => setSetup('instant')} data-testid="start-instant-options" />
              <Button variant="outline" startIcon={CalendarClock} onClick={() => setSetup('later')} data-testid="create-later">
                {t('meetings.createLater')}
              </Button>
              <Button variant="outline" startIcon={CalendarPlus} onClick={() => setScheduling(true)} data-testid="schedule-meeting">
                {t('meetings.schedule')}
              </Button>
            </>
          )
        }
      />
      <PersonalRoomCard />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label={t('meetings.scopeLabel')}
          value={scope}
          onValueChange={setScope}
          segments={(['upcoming', 'past', 'all'] as const).map((s) => ({ value: s, label: t(`meetings.scope.${s}`) }))}
        />
        {mayViewAll && <Switch label={t('meetings.wholeCompany')} checked={wholeCompany} onCheckedChange={setWholeCompany} />}
      </div>
      <QueryState
        isPending={meetings.isPending}
        error={meetings.error}
        onRetry={() => void meetings.refetch()}
        empty={!meetings.items.length}
        emptyText={scope === 'upcoming' ? t('meetings.emptyUpcoming') : t('meetings.empty')}
      >
        <div className="grid gap-3" data-testid="meeting-list">
          {meetings.items.map((m, i) => (
            <MeetingCard key={m.id} meeting={m} index={i} />
          ))}
        </div>
        <LoadMore query={meetings} />
      </QueryState>
      <MeetingDialog open={scheduling} onClose={() => setScheduling(false)} />
      <LazyMeetingSetupDialog open={!!setup} mode={setup ?? 'instant'} onClose={() => setSetup(null)} />
    </div>
  );
}

function MeetingCard({ meeting: m, index }: { meeting: MeetingDto; index: number }) {
  const { t } = useTranslation();
  const { dateTime } = useFormat();
  const notifier = useNotifier();
  const { copy } = useCopy();
  const activeOrgId = useAuth((s) => s.me?.activeOrgId);
  const personal = useAuth((s) => s.me?.memberships.some((x) => x.orgId === m.orgId && x.orgType === 'personal'));
  const joinable = m.status === 'scheduled' || m.status === 'live';
  const relationTone = m.myRelation === 'organizer' ? 'primary' : m.myRelation === 'invited' ? 'accent' : 'neutral';
  return (
    <Card
      className="lift flex animate-enter flex-col gap-3 p-4 shadow-none sm:flex-row sm:items-center"
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
      data-testid="meeting-card"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/app/meetings/$id" params={{ id: m.id }} className="min-w-0 truncate font-semibold text-fg hover:underline" dir="auto">
            {m.title}
          </Link>
          <MeetingStatusBadge status={m.status} />
          <Badge tone={relationTone} data-testid="meeting-relation" data-relation={m.myRelation}>
            {t(`meetings.relation.${m.myRelation}`)}
          </Badge>
        </div>
        {m.orgId !== activeOrgId && (
          <Typography variant="caption" className="block" dir="auto" data-testid="meeting-org">
            {personal ? t('portal.personal') : m.orgName}
          </Typography>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-muted">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-4" aria-hidden />
            {m.startAt ? dateTime(m.startAt) : m.type === 'instant' ? t('meetings.noStart') : t('meetings.noSetTime')}
            {m.type === 'scheduled' && !!m.startAt && ` · ${t('meetings.minutes', { count: m.durationMin })}`}
          </span>
          <span dir="auto">{t('meetings.organizedBy', { name: m.ownerName })}</span>
          <span className="font-mono text-xs" dir="ltr">
            {m.code}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <IconButton icon={Link2} label={t('meetings.copyLink')} onClick={() => void copy(shareLink(m.code)).then(() => notifier.success(t('meetings.linkCopied')))} />
        {joinable && (
          <Link to="/$meetingId" params={{ meetingId: m.code }} className={buttonStyles({ size: 'sm' })} data-testid="join-meeting">
            {t('meetings.join')}
          </Link>
        )}
      </div>
    </Card>
  );
}
