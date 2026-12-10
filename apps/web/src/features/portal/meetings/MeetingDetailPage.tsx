import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Ban, Check, Link2, Pencil, Video } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { MeetingSettings } from '@dmeet/contracts';
import { portalPages, useAuth, useCancelMeeting, useFormat, useMeeting, useNotifier, useRunAction, useSessions } from '@dmeet/shared';
import { Badge, Button, buttonStyles, Card, Dialog, Typography } from '@/components/ui';
import { useCopy } from '@/hooks/use-copy';
import { shareLink } from '@/lib/links';
import { PageHeader } from '../PortalLayout';
import { Field, LoadMore, QueryState } from '../common';
import { SessionsTable } from '../insights/SessionsTable';
import { LazyMeetingSetupDialog } from '@/features/meeting-setup/LazyMeetingSetupDialog';
import { MeetingDialog } from './MeetingDialog';
import { MeetingStatusBadge } from './MeetingStatusBadge';

export function MeetingDetailPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const me = useAuth((s) => s.me);
  const { dateTime } = useFormat();
  const notifier = useNotifier();
  const run = useRunAction();
  const { copy, copied } = useCopy();
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const meeting = useMeeting(id);
  const showInsights = portalPages(me).has('insights');
  const sessions = useSessions({ meetingId: id }, { enabled: showInsights && !!meeting.data });
  const cancel = useCancelMeeting(id, {
    onSuccess: () => {
      notifier.success(t('meetings.cancelled'));
      setCancelling(false);
    },
  });

  return (
    <div data-testid="meeting-detail">
      <Link to="/app/meetings" className={buttonStyles({ variant: 'ghost', size: 'sm', className: '-ms-3 mb-2' })}>
        <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
        {t('meetings.title')}
      </Link>
      <QueryState isPending={meeting.isPending} error={meeting.error} onRetry={() => void meeting.refetch()}>
        {meeting.data &&
          (() => {
            const m = meeting.data;
            const active = m.status === 'scheduled' || m.status === 'live';
            const personalRoom = m.type === 'personal_room';
            return (
              <>
                <PageHeader
                  title={m.title}
                  actions={
                    <>
                      {active && (
                        <Link to="/$meetingId" params={{ meetingId: m.code }} className={buttonStyles({})} data-testid="detail-join">
                          <Video className="size-5" aria-hidden />
                          {t('meetings.join')}
                        </Link>
                      )}
                      <Button
                        variant="outline"
                        startIcon={copied ? Check : Link2}
                        onClick={() => void copy(shareLink(m.code)).then(() => notifier.success(t('meetings.linkCopied')))}
                      >
                        {t('meetings.copyLink')}
                      </Button>
                      {m.canManage && active && (
                        <>
                          <Button variant="outline" startIcon={Pencil} onClick={() => setEditing(true)} data-testid="edit-meeting">
                            {t('meetings.edit')}
                          </Button>
                          {/* A personal room is never deleted: its owner gets a new link instead. */}
                          {!personalRoom && (
                            <Button variant="danger-soft" startIcon={Ban} onClick={() => setCancelling(true)} data-testid="cancel-meeting">
                              {t('meetings.cancel')}
                            </Button>
                          )}
                        </>
                      )}
                    </>
                  }
                />
                <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
                  <Card className="grid gap-5 p-5 shadow-none sm:grid-cols-2">
                    <Field label={t('meetings.when')}>
                      {m.startAt ? dateTime(m.startAt) : m.type === 'instant' ? t('meetings.noStart') : t('meetings.noSetTime')}
                      {m.type === 'scheduled' && !!m.startAt && <span className="text-fg-muted"> · {t('meetings.minutes', { count: m.durationMin })}</span>}
                    </Field>
                    <Field label={t('members.status')}>
                      <MeetingStatusBadge status={m.status} /> <Badge>{t(`meetings.type.${m.type}`)}</Badge>
                    </Field>
                    <Field label={t('meetings.code')}>
                      <span className="font-mono" dir="ltr" data-testid="meeting-code">
                        {m.code}
                      </span>
                    </Field>
                    <Field label={t('meetings.organizer')}>
                      <span dir="auto">{m.ownerName}</span>
                    </Field>
                    <Field label={t('meetings.link')} className="sm:col-span-2">
                      <span className="break-all font-mono text-xs" dir="ltr">
                        {shareLink(m.code)}
                      </span>
                    </Field>
                    {m.canManage && (
                      <Field label={t('meetings.passcode')}>
                        <span className="font-mono" dir="ltr">
                          {m.passcode ?? t('meetings.noPasscode')}
                        </span>
                      </Field>
                    )}
                    <Field label={t('meetings.cohosts')}>{m.cohosts.length ? m.cohosts.map((c) => c.displayName).join(', ') : t('meetings.noCohosts')}</Field>
                    {m.canManage && (
                      <Field label={t('invitees.title')}>
                        <span data-testid="meeting-invitee-list">{m.invitees.length ? m.invitees.map((i) => i.displayName ?? i.email).join(', ') : t('invitees.none')}</span>
                      </Field>
                    )}
                    {m.description && (
                      <Field label={t('meetings.description')} className="sm:col-span-2">
                        <p className="whitespace-pre-wrap" dir="auto">
                          {m.description}
                        </p>
                      </Field>
                    )}
                  </Card>
                  <Card className="space-y-3 p-5 shadow-none">
                    <Typography variant="title">{t('meetings.options')}</Typography>
                    <OptionsSummary settings={m.effectiveSettings} />
                  </Card>
                </div>
                {showInsights && (
                  <section className="mt-8 space-y-3">
                    <Typography variant="h3">{t('meetings.sessions')}</Typography>
                    <QueryState isPending={sessions.isPending} error={sessions.error} empty={!sessions.items.length} emptyText={t('meetings.noSessions')}>
                      <SessionsTable sessions={sessions.items} />
                      <LoadMore query={sessions} />
                    </QueryState>
                  </section>
                )}
                {personalRoom ? (
                  <LazyMeetingSetupDialog open={editing} onClose={() => setEditing(false)} mode="personal_room" room={m} />
                ) : (
                  <MeetingDialog open={editing} onClose={() => setEditing(false)} meeting={m} />
                )}
                <Dialog
                  open={cancelling}
                  onClose={() => setCancelling(false)}
                  title={t('meetings.cancelTitle')}
                  description={t('meetings.cancelText')}
                  footer={
                    <>
                      <Button variant="ghost" onClick={() => setCancelling(false)}>
                        {t('meetings.keep')}
                      </Button>
                      <Button variant="danger" loading={cancel.isPending} onClick={() => void run(() => cancel.mutateAsync())} data-testid="confirm-cancel">
                        {t('meetings.cancel')}
                      </Button>
                    </>
                  }
                />
              </>
            );
          })()}
      </QueryState>
    </div>
  );
}

function OptionsSummary({ settings: s }: { settings: MeetingSettings }) {
  const { t } = useTranslation();
  const on = (v: boolean) => (v ? '✓' : '—');
  const rows: [string, string][] = [
    [t('meetingOptions.whoCanJoin'), t(`meetingOptions.whoCanJoinOption.${s.whoCanJoin}`)],
    [t('meetingOptions.waitingRoom'), s.waitingRoom ? t(`meetingOptions.lobbyBypassOption.${s.lobbyBypass}`) : on(false)],
    [t('meetingOptions.joinBeforeHost'), on(s.joinBeforeHost)],
    [t('meetingOptions.muteOnEntry'), on(s.muteOnEntry)],
    [t('meetingOptions.videoOffOnEntry'), on(s.videoOffOnEntry)],
    [t('meetingOptions.chat'), on(s.chat)],
    [t('meetingOptions.reactions'), on(s.reactions)],
    [t('meetingOptions.screenShare'), t(`meetingOptions.screenShareOption.${s.screenShare}`)],
    [t('meetingOptions.maxParticipants'), String(s.maxParticipants)],
  ];
  return (
    <dl className="space-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3">
          <dt className="text-fg-muted">{k}</dt>
          <dd className="text-end font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
