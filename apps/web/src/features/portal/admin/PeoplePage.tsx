import { useState, type FormEvent } from 'react';
import { Check, Copy, Crown, MoreHorizontal, RotateCw, Search, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { type InvitationDto, type MemberDto, type RoleDto, type UpdateMemberRequest } from '@dmeet/contracts';
import {
  roleLabel,
  useAuth,
  useCan,
  useDebouncedValue,
  useFormat,
  useInvitations,
  useInvite,
  useMembers,
  useNotifier,
  useResendInvitation,
  useRevokeInvitation,
  useRoles,
  useRunAction,
  useUpdateMember,
} from '@dmeet/shared';
import { Avatar, Badge, Button, Dialog, IconButton, Menu, MenuItem, MenuSeparator, Popover, Select, TextField, Typography } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';
import { useCopy } from '@/hooks/use-copy';
import { PageHeader } from '../PortalLayout';
import { LoadMore, QueryState, Table, td } from '../common';
import { useGrantableRoles } from './use-grantable-roles';

export function PeoplePage() {
  const { t } = useTranslation();
  const can = useCan();
  const me = useAuth((s) => s.me)!;
  const orgId = me.activeOrgId!;
  const orgName = me.memberships.find((m) => m.orgId === orgId)?.orgName ?? '';
  const manage = can('members.manage');
  const [inviting, setInviting] = useState(false);
  const [resent, setResent] = useState<InvitationDto | null>(null);
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim());
  const members = useMembers(orgId, q);
  const roles = useRoles(orgId);
  const invitations = useInvitations(orgId, manage);
  // Pending, and lapsed in the last week (to resend).
  const pending = invitations.data?.filter((i) => i.status === 'pending' || i.status === 'expired') ?? [];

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
      <TextField
        label={t('members.search')}
        hideLabel
        startIcon={Search}
        placeholder={t('members.searchPlaceholder')}
        value={search}
        maxLength={100}
        onChange={(e) => setSearch(e.target.value)}
        containerClassName="mb-4 max-w-sm"
        type="search"
        data-testid="members-search"
      />
      <QueryState isPending={members.isPending} error={members.error} onRetry={() => void members.refetch()} empty={!members.items.length} emptyText={t('members.noMatches')}>
        <Table testId="members-table" head={[t('members.name'), t('members.role'), t('members.status'), t('members.lastSeen'), '']}>
          {members.items.map((m) => (
            <MemberRow key={m.id} member={m} role={roles.data?.find((r) => r.id === m.roleRef?.id) ?? null} orgId={orgId} manage={manage} isMe={m.userId === me.user.id} />
          ))}
        </Table>
        <LoadMore query={members} />
      </QueryState>
      {manage && !!pending.length && (
        <section className="mt-8 space-y-3">
          <Typography variant="h3">{t('members.pending')}</Typography>
          <Table head={[t('members.inviteEmail'), t('members.role'), '', '']}>
            {pending.map((i) => (
              <InvitationRow key={i.id} invitation={i} orgId={orgId} onResent={setResent} />
            ))}
          </Table>
        </section>
      )}
      <InviteDialog open={inviting} onClose={() => setInviting(false)} orgId={orgId} />
      <Dialog open={!!resent} onClose={() => setResent(null)} title={t('members.resent')} description={t('members.resentText')}>
        {resent?.link && <InviteLink link={resent.link} emailed={resent.emailed} onClose={() => setResent(null)} />}
      </Dialog>
    </div>
  );
}

function MemberRow({ member: m, role, orgId, manage, isMe }: { member: MemberDto; role: RoleDto | null; orgId: string; manage: boolean; isMe: boolean }) {
  const { t } = useTranslation();
  const { dateTime } = useFormat();
  const notifier = useNotifier();
  const run = useRunAction();
  const updateMember = useUpdateMember(orgId);
  const grantable = useGrantableRoles(role, { userId: m.userId, isOwner: m.isOwner }).filter((r) => r.id !== m.roleRef?.id);
  const update = (body: UpdateMemberRequest) =>
    run(async () => {
      await updateMember.mutateAsync({ memberId: m.id, body: { ...body, updatedAt: m.updatedAt } });
      notifier.success(t('members.updated'));
    });
  // Changing someone's status follows the same rule as moving them: only if you could give their role.
  const canEdit = manage && !isMe && !m.isOwner && (grantable.length > 0 || !role);

  return (
    <tr data-testid="member-row" data-email={m.email}>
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
        <div className="flex flex-wrap items-center gap-1">
          {m.isOwner && (
            <Badge tone="accent" title={t('members.ownerHint')} data-testid="owner-badge">
              <Crown aria-hidden />
              {t('roles.owner')}
            </Badge>
          )}
          {m.roleRef && (!m.isOwner || m.roleRef.key !== 'admin') && (
            <Badge tone={m.roleRef.key === 'admin' ? 'primary' : 'neutral'} data-testid="member-role">
              {roleLabel(m.roleRef, t)}
            </Badge>
          )}
        </div>
      </td>
      <td className={td}>
        <Badge tone={m.status === 'active' ? 'success' : m.status === 'deactivated' ? 'danger' : 'neutral'}>{t(`members.statusValue.${m.status}`)}</Badge>
      </td>
      <td className={td}>{m.lastLoginAt ? dateTime(m.lastLoginAt) : t('members.never')}</td>
      <td className={`${td} text-end`}>
        {canEdit && (
          <Popover
            align="end"
            className="w-60"
            trigger={({ toggle }) => (
              <IconButton icon={MoreHorizontal} label={t('members.actions', { name: m.displayName })} size="sm" onClick={toggle} data-testid="member-actions" />
            )}
          >
            {({ close }) => (
              <Menu label={t('members.roleMenuLabel')}>
                {grantable.map((r) => (
                  <MenuItem
                    key={r.id}
                    label={`${t('members.changeRole')}: ${roleLabel(r, t)}`}
                    data-testid={`member-role-option-${r.key ?? r.name}`}
                    onSelect={() => {
                      close();
                      void update({ roleId: r.id });
                    }}
                  />
                ))}
                {!!grantable.length && <MenuSeparator />}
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

function InvitationRow({ invitation: i, orgId, onResent }: { invitation: InvitationDto; orgId: string; onResent: (sent: InvitationDto) => void }) {
  const { t } = useTranslation();
  const { relative } = useFormat();
  const notifier = useNotifier();
  const run = useRunAction();
  const revoke = useRevokeInvitation(orgId);
  const resend = useResendInvitation(orgId);
  return (
    <tr data-testid="invitation-row" data-email={i.email}>
      <td className={td} dir="ltr">
        {i.email}
      </td>
      <td className={td}>{roleLabel(i.roleRef, t)}</td>
      <td className={td}>
        {i.status === 'expired' ? (
          <Badge tone="warning" data-testid="invitation-expired">
            {t('members.expired')}
          </Badge>
        ) : (
          t('members.expiresIn', { relative: relative(i.expiresAt) })
        )}
      </td>
      <td className={`${td} text-end`}>
        <div className="flex justify-end gap-1">
          <Button
            variant="soft"
            size="sm"
            startIcon={RotateCw}
            loading={resend.isPending}
            onClick={() => void run(async () => onResent(await resend.mutateAsync(i.id)))}
            data-testid="invitation-resend"
          >
            {t('members.resend')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              void run(async () => {
                await revoke.mutateAsync(i.id);
                notifier.success(t('members.revoked'));
              })
            }
          >
            {t('members.revoke')}
          </Button>
        </div>
      </td>
    </tr>
  );
}

/** A new invitation link to copy: the only way to pass it on when it isn't emailed. */
function InviteLink({ link, emailed, onClose }: { link: string; emailed?: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { copy, copied } = useCopy();
  return (
    <div className="space-y-3">
      <TextField
        label={t('members.inviteLink')}
        value={link}
        readOnly
        dir="ltr"
        onFocus={(e) => e.target.select()}
        hint={t(emailed ? 'members.linkEmailed' : 'members.linkNotEmailed')}
        data-testid="invite-link"
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.close')}
        </Button>
        <Button startIcon={copied ? Check : Copy} onClick={() => void copy(link)}>
          {copied ? t('common.copied') : t('members.copyInviteLink')}
        </Button>
      </div>
    </div>
  );
}

function InviteDialog({ open, onClose, orgId }: { open: boolean; onClose: () => void; orgId: string }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const invite = useInvite(orgId);
  const roles = useGrantableRoles(null, { userId: null, isOwner: false });
  const chosen = roleId || roles.find((r) => r.key === 'employee')?.id || roles[0]?.id || '';
  const close = () => {
    onClose();
    setEmail('');
    setRoleId('');
    invite.reset();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (email.trim()) invite.mutate({ email: email.trim().toLowerCase(), roleId: chosen || undefined });
  };

  return (
    <Dialog open={open} onClose={close} title={t('members.inviteTitle')} description={t('members.inviteText')}>
      {invite.data?.link ? (
        <InviteLink link={invite.data.link} emailed={invite.data.emailed} onClose={close} />
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <TextField
            label={t('members.inviteEmail')}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('auth.emailPlaceholder')}
            dir="ltr"
            autoFocus
            data-testid="invite-email"
          />
          <Select
            label={t('members.role')}
            value={chosen}
            onValueChange={setRoleId}
            options={roles.map((r) => ({ value: r.id, label: roleLabel(r, t) }))}
            data-testid="invite-role"
          />
          {invite.isError && <FormError error={invite.error} />}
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
