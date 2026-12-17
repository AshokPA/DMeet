import { useState } from 'react';
import { Building2, MailWarning, RotateCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PlatformOrgDto } from '@dmeet/contracts';
import { useCan, useEmailStatus, useFormat, usePlatformOrgs, useSessions } from '@dmeet/shared';
import { Badge, Button, IconButton, Typography } from '@/components/ui';
import { PageHeader } from '../PortalLayout';
import { LoadMore, QueryState, Table, td } from '../common';
import { SessionsTable } from '../insights/SessionsTable';
import { NewCompanyDialog, OwnerInviteDialog } from './platform/CompanyLinkDialogs';

export function PlatformPage() {
  const { t } = useTranslation();
  const can = useCan();
  const { date } = useFormat();
  const orgs = usePlatformOrgs();
  const sessions = useSessions({ all: true });
  const manage = can('platform.manage');
  const [creating, setCreating] = useState(false);
  const [resending, setResending] = useState<PlatformOrgDto | null>(null);
  return (
    <div data-testid="platform-page">
      <PageHeader title={t('platform.title')} subtitle={t('platform.subtitle')} />
      {manage && <EmailBanner />}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Typography variant="h3">{t('platform.companies')}</Typography>
          {manage && (
            <Button startIcon={Building2} onClick={() => setCreating(true)} data-testid="platform-new-company">
              {t('platform.newCompany')}
            </Button>
          )}
        </div>
        <QueryState isPending={orgs.isPending} error={orgs.error} onRetry={() => void orgs.refetch()}>
          <Table head={[t('company.name'), t('platform.type'), t('platform.ownerColumn'), t('platform.members'), t('platform.meetings'), t('platform.created'), '']}>
            {orgs.items.map((o) => (
              <tr key={o.id} data-testid="platform-org-row" data-org={o.name}>
                <td className={`${td} font-medium`} dir="auto">
                  {o.name}
                </td>
                <td className={td}>{t(`platform.typeValue.${o.type}`)}</td>
                <td className={td}>
                  <OwnerStatus org={o} />
                </td>
                <td className={`${td} tabular-nums`}>{o.memberCount}</td>
                <td className={`${td} tabular-nums`}>{o.meetingCount}</td>
                <td className={td}>{date(o.createdAt)}</td>
                <td className={`${td} text-end`}>
                  {manage && o.claimable && (
                    <IconButton icon={RotateCw} size="sm" label={t('platform.resendOwner')} onClick={() => setResending(o)} data-testid="platform-resend-owner" />
                  )}
                </td>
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
      <NewCompanyDialog open={creating} onClose={() => setCreating(false)} />
      <OwnerInviteDialog org={resending} onClose={() => setResending(null)} />
    </div>
  );
}

/** Shown only while email can't be sent: the only warning staff get, since email can't report itself. */
function EmailBanner() {
  const { t } = useTranslation();
  const { dateTime } = useFormat();
  const { data } = useEmailStatus();
  if (!data || data.state === 'ready' || data.state === 'log') return null;
  return (
    <div
      role="status"
      className="mb-6 flex max-w-2xl items-start gap-3 rounded-2xl bg-warning/15 p-4 text-sm text-warning-soft-fg"
      data-testid="email-banner"
      data-state={data.state}
    >
      <MailWarning className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="space-y-1">
        <p className="font-semibold">{t(`platform.email.${data.state}`)}</p>
        <p>{t('platform.email.effect')}</p>
        {(data.since || data.waiting > 0) && (
          <p>
            {[data.since && t('platform.email.since', { when: dateTime(data.since) }), data.waiting > 0 && t('platform.email.waiting', { count: data.waiting })]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </div>
    </div>
  );
}

/** Who holds the Super admin seat, or the invitation that will fill it. */
function OwnerStatus({ org: o }: { org: PlatformOrgDto }) {
  const { t } = useTranslation();
  const { relative } = useFormat();
  if (o.type !== 'company') return null;
  const invite = o.ownerInvitation;
  const status = o.ownerName ? 'owner' : (invite?.status ?? 'none');
  return (
    <span data-testid="platform-owner-status" data-status={status}>
      {o.ownerName ? (
        <span dir="auto">{o.ownerName}</span>
      ) : invite?.status === 'pending' ? (
        <Badge tone="accent">{t('platform.invitedAs', { email: invite.email, relative: relative(invite.expiresAt) })}</Badge>
      ) : invite ? (
        <Badge tone="warning">{t('platform.expired', { email: invite.email })}</Badge>
      ) : (
        <Typography variant="caption">{t('platform.noOwner')}</Typography>
      )}
    </span>
  );
}
