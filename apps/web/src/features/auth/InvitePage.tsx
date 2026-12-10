import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Check, Crown, LogIn, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { InvitationPreviewDto } from '@dmeet/contracts';
import { ApiError, roleLabel, useApi, useAuth, useErrorMessage, useFormat, useInvitation, useNotifier } from '@dmeet/shared';
import { Badge, Button, buttonStyles, Spinner, TextField, Typography } from '@/components/ui';
import { AuthLayout, FormError } from './AuthLayout';

type Reason = 'expired' | 'revoked' | 'accepted' | 'not-found';

/** A link that can't be used, with why: expired (48 hours), replaced or withdrawn, already used, or unknown. */
export function InvitationProblem({ preview }: { preview: InvitationPreviewDto | undefined }) {
  const { t } = useTranslation();
  const reason: Reason = preview && preview.status !== 'pending' ? preview.status : 'not-found';
  const text =
    reason === 'expired'
      ? preview?.inviterName
        ? t('auth.invite.expired', { inviter: preview.inviterName })
        : t('auth.invite.expiredNoInviter')
      : reason === 'revoked'
        ? t('auth.invite.revoked')
        : reason === 'accepted'
          ? t('auth.invite.accepted')
          : t('auth.invite.notFound');
  return (
    <AuthLayout title={t('auth.invite.invalid')}>
      <div className="space-y-4" data-testid="invite-invalid" data-reason={reason}>
        <Typography variant="description">{text}</Typography>
        {reason === 'accepted' ? (
          <Link to="/login" className={buttonStyles({ fullWidth: true })}>
            <LogIn className="size-5" aria-hidden />
            {t('auth.signIn')}
          </Link>
        ) : (
          <Link to="/" className={buttonStyles({ variant: 'outline', fullWidth: true })}>
            {t('common.backHome')}
          </Link>
        )}
      </div>
    </AuthLayout>
  );
}

/** /invite/:token: see who invited you and accept. */
export function InvitePage({ token }: { token: string }) {
  const { t } = useTranslation();
  const { api, logout } = useApi();
  const navigate = useNavigate();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const { relative } = useFormat();
  const { status, me } = useAuth();
  const preview = useInvitation(token, { retry: false });
  const [company, setCompany] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (preview.isPending || status === 'loading') {
    return (
      <AuthLayout title={t('common.loading')}>
        <Spinner className="mx-auto size-6" />
      </AuthLayout>
    );
  }
  const inv = preview.data;
  if (!inv || inv.status !== 'pending') return <InvitationProblem preview={inv} />;

  const role = roleLabel(inv.roleRef, t) || t('roles.employee');
  const companyName = (company ?? inv.orgName).trim();
  const accept = async () => {
    setBusy(true);
    setError('');
    try {
      await api.acceptInvitation(token, inv.grantsOwner && companyName !== inv.orgName ? { companyName } : {});
      notifier.success(t('auth.invite.joined', { org: inv.grantsOwner ? companyName : inv.orgName }));
      void navigate({ to: '/app' });
    } catch (err) {
      // Expired or replaced while the page was open: the refetch shows why.
      if (err instanceof ApiError && err.code === 'not-found') void preview.refetch();
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const signedInAs = me?.user.email;
  const wrongAccount = status === 'signed-in' && signedInAs !== inv.email;

  return (
    <AuthLayout
      title={t('auth.invite.title', { org: inv.orgName })}
      subtitle={
        inv.grantsOwner
          ? t('auth.ownerInvite.subtitle', { org: inv.orgName })
          : inv.inviterName
            ? t('auth.invite.text', { inviter: inv.inviterName, email: inv.email, role })
            : t('auth.invite.textNoInviter', { email: inv.email, role })
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        {inv.grantsOwner && (
          <Badge tone="accent" data-testid="invite-owner-badge">
            <Crown aria-hidden />
            {t('auth.ownerInvite.badge')}
          </Badge>
        )}
        <Typography variant="caption" data-testid="invite-expires">
          {t('auth.invite.expires', { relative: relative(inv.expiresAt) })}
        </Typography>
      </div>
      {error && <FormError>{error}</FormError>}
      {status === 'signed-in' && !wrongAccount && (
        <div className="space-y-4">
          {inv.grantsOwner && (
            <TextField
              label={t('auth.ownerInvite.nameLabel')}
              value={company ?? inv.orgName}
              maxLength={80}
              onChange={(e) => setCompany(e.target.value)}
              hint={t('auth.ownerInvite.nameHint')}
              dir="auto"
              data-testid="invite-company-name"
            />
          )}
          <Button
            size="lg"
            fullWidth
            startIcon={Check}
            loading={busy}
            disabled={inv.grantsOwner && companyName.length < 2}
            onClick={() => void accept()}
            data-testid="invite-accept"
          >
            {t('auth.invite.accept')}
          </Button>
        </div>
      )}
      {wrongAccount && (
        <>
          <FormError>{t('auth.invite.wrongAccount', { email: inv.email, current: signedInAs })}</FormError>
          <Button variant="outline" fullWidth onClick={() => void logout()}>
            {t('auth.signOut')}
          </Button>
        </>
      )}
      {status === 'signed-out' && (
        <div className="grid gap-3">
          <Link to="/register" search={{ invite: token }} className={buttonStyles({ size: 'lg', fullWidth: true })} data-testid="invite-register">
            <UserPlus className="size-5" aria-hidden />
            {t('auth.invite.createToAccept')}
          </Link>
          <Link to="/login" search={{ invite: token }} className={buttonStyles({ variant: 'outline', size: 'lg', fullWidth: true })}>
            <LogIn className="size-5" aria-hidden />
            {t('auth.invite.signInToAccept')}
          </Link>
        </div>
      )}
    </AuthLayout>
  );
}
