import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, MoreHorizontal, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { canAssignRole, ORG_ROLES, type InvitationDto, type MemberDto, type OrgRole } from '@dmeet/contracts';
import { useApi, useAuth, useCan, useErrorMessage, useFormat, useNotifier, useRunAction } from '@dmeet/shared';
import { Avatar, Badge, Button, Dialog, IconButton, Menu, MenuItem, MenuSeparator, Popover, Select, TextField, Typography } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';
import { useCopy } from '@/hooks/use-copy';
import { PageHeader } from '../PortalLayout';
import { QueryState, Table, td } from '../common';

export function PeoplePage() {
  const { t } = useTranslation();
  const { api } = useApi();
  const can = useCan();
  const me = useAuth((s) => s.me)!;
  const orgId = me.activeOrgId!;
  const orgName = me.memberships.find((m) => m.orgId === orgId)?.orgName ?? '';
  const manage = can('members.manage');
  const [inviting, setInviting] = useState(false);
  const members = useQuery({ queryKey: ['members', orgId], queryFn: () => api.members(orgId) });
  const invitations = useQuery({ queryKey: ['invitations', orgId], queryFn: () => api.invitations(orgId), enabled: manage });

  return (
    <div data-testid="people-page">
      <PageHeader
        title={t('members.title')}
        subtitle={t('members.subtitle', { org: orgName })}
        actions={
          manage && (
            <Button startIcon={UserPlus} onClick={() => setInviting(true)} data-testid="invite-button">
              {t('members.invite')}
            </Button>
          )
        }
      />
      <QueryState isPending={members.isPending} error={members.error} onRetry={() => void members.refetch()}>
        <Table testId="members-table" head={[t('members.name'), t('members.role'), t('members.status'), t('members.lastSeen'), '']}>
          {members.data?.map((m) => <MemberRow key={m.id} member={m} orgId={orgId} manage={manage} myRole={me.role!} isMe={m.userId === me.user.id} />)}
        </Table>
      </QueryState>
      {manage && !!invitations.data?.filter((i) => i.status === 'pending').length && (
        <section className="mt-8 space-y-3">
          <Typography variant="h3">{t('members.pending')}</Typography>
          <Table head={[t('members.inviteEmail'), t('members.role'), '', '']}>
            {invitations.data
              .filter((i) => i.status === 'pending')
              .map((i) => (
                <InvitationRow key={i.id} invitation={i} orgId={orgId} />
              ))}
          </Table>
        </section>
      )}
      <InviteDialog open={inviting} onClose={() => setInviting(false)} orgId={orgId} myRole={me.role!} />
    </div>
  );
}

function MemberRow({ member: m, orgId, manage, myRole, isMe }: { member: MemberDto; orgId: string; manage: boolean; myRole: OrgRole; isMe: boolean }) {
  const { t } = useTranslation();
  const { api } = useApi();
  const { dateTime } = useFormat();
  const notifier = useNotifier();
  const run = useRunAction();
  const queryClient = useQueryClient();
  const update = (body: Parameters<typeof api.updateMember>[2]) =>
    run(async () => {
      await api.updateMember(orgId, m.id, body);
      notifier.success(t('members.updated'));
      await queryClient.invalidateQueries({ queryKey: ['members', orgId] });
    });
  const roles = ORG_ROLES.filter((r) => r !== m.role && canAssignRole(myRole, m.role, r));
  const canEdit = manage && !isMe && (myRole === 'owner' || m.role !== 'owner');

  return (
    <tr data-testid="member-row">
      <td className={td}>
        <div className="flex items-center gap-3">
          <Avatar name={m.displayName} size="sm" />
          <div className="min-w-0">
            <div className="truncate font-medium" dir="auto">
              {m.displayName} {isMe && <span className="text-fg-subtle">({t('members.you')})</span>}
            </div>
            <div className="truncate text-xs text-fg-muted" dir="ltr">
              {m.email}
            </div>
          </div>
        </div>
      </td>
      <td className={td}>
        <Badge tone={m.role === 'owner' || m.role === 'admin' ? 'primary' : 'neutral'}>{t(`roles.${m.role}`)}</Badge>
      </td>
      <td className={td}>
        <Badge tone={m.status === 'active' ? 'success' : m.status === 'deactivated' ? 'danger' : 'neutral'}>{t(`members.statusValue.${m.status}`)}</Badge>
      </td>
      <td className={td}>{m.lastLoginAt ? dateTime(m.lastLoginAt) : t('members.never')}</td>
      <td className={`${td} text-end`}>
        {canEdit && (
          <Popover
            align="end"
            className="w-56"
            trigger={({ toggle }) => <IconButton icon={MoreHorizontal} label={t('members.actions', { name: m.displayName })} size="sm" onClick={toggle} data-testid="member-actions" />}
          >
            {({ close }) => (
              <Menu>
                {roles.map((r) => (
                  <MenuItem
                    key={r}
                    label={`${t('members.changeRole')}: ${t(`roles.${r}`)}`}
                    onSelect={() => {
                      close();
                      void update({ role: r });
                    }}
                  />
                ))}
                <MenuSeparator />
                <MenuItem
                  label={m.status === 'deactivated' ? t('members.reactivate') : t('members.deactivate')}
                  tone={m.status === 'deactivated' ? 'default' : 'danger'}
                  onSelect={() => {
                    close();
                    void update({ status: m.status === 'deactivated' ? 'active' : 'deactivated' });
                  }}
                />
              </Menu>
            )}
          </Popover>
        )}
      </td>
    </tr>
  );
}

function InvitationRow({ invitation: i, orgId }: { invitation: InvitationDto; orgId: string }) {
  const { t } = useTranslation();
  const { api } = useApi();
  const { date } = useFormat();
  const notifier = useNotifier();
  const run = useRunAction();
  const queryClient = useQueryClient();
  return (
    <tr data-testid="invitation-row">
      <td className={td} dir="ltr">
        {i.email}
      </td>
      <td className={td}>{t(`roles.${i.role}`)}</td>
      <td className={td}>{t('members.expires', { date: date(i.expiresAt) })}</td>
      <td className={`${td} text-end`}>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            void run(async () => {
              await api.revokeInvitation(orgId, i.id);
              notifier.success(t('members.revoked'));
              await queryClient.invalidateQueries({ queryKey: ['invitations', orgId] });
            })
          }
        >
          {t('members.revoke')}
        </Button>
      </td>
    </tr>
  );
}

function InviteDialog({ open, onClose, orgId, myRole }: { open: boolean; onClose: () => void; orgId: string; myRole: OrgRole }) {
  const { t } = useTranslation();
  const { api } = useApi();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const { copy, copied } = useCopy();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<OrgRole>('member');
  const invite = useMutation({
    mutationFn: () => api.invite(orgId, { email: email.trim().toLowerCase(), role }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['invitations', orgId] }),
  });
  const close = () => {
    onClose();
    setEmail('');
    invite.reset();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (email.trim()) invite.mutate();
  };
  const roles = ORG_ROLES.filter((r) => canAssignRole(myRole, 'guest', r));

  return (
    <Dialog open={open} onClose={close} title={t('members.inviteTitle')} description={t('members.inviteText')}>
      {invite.data?.link ? (
        <div className="space-y-3">
          <TextField label={t('members.inviteLink')} value={invite.data.link} readOnly dir="ltr" onFocus={(e) => e.target.select()} data-testid="invite-link" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>
              {t('common.close')}
            </Button>
            <Button startIcon={copied ? Check : Copy} onClick={() => void copy(invite.data.link!)}>
              {copied ? t('common.copied') : t('members.copyInviteLink')}
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <TextField label={t('members.inviteEmail')} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('auth.emailPlaceholder')} dir="ltr" autoFocus data-testid="invite-email" />
          <Select label={t('members.role')} value={role} onValueChange={(r) => setRole(r as OrgRole)} options={roles.map((r) => ({ value: r, label: t(`roles.${r}`) }))} data-testid="invite-role" />
          {invite.isError && <FormError>{errorMessage(invite.error)}</FormError>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={invite.isPending} disabled={!email.trim()} data-testid="invite-submit">
              {t('members.sendInvite')}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
