import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Check, LogIn, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApi, useAuth, useErrorMessage, useNotifier } from '@dmeet/shared';
import { Button, buttonStyles, Spinner } from '@/components/ui';
import { AuthLayout, FormError } from './AuthLayout';

/** /invite/:token: see who invited you and accept. */
export function InvitePage({ token }: { token: string }) {
  const { t } = useTranslation();
  const { api, logout } = useApi();
  const navigate = useNavigate();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const { status, me } = useAuth();
  const preview = useQuery({ queryKey: ['invitation', token], queryFn: () => api.invitation(token), retry: false });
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
  if (!inv || inv.status !== 'pending') {
    return (
      <AuthLayout title={t('auth.invite.invalid')}>
        <Link to="/" className={buttonStyles({ variant: 'outline', fullWidth: true })}>
          {t('common.backHome')}
        </Link>
      </AuthLayout>
    );
  }

  const role = t(`roles.${inv.role}`);
  const accept = async () => {
    setBusy(true);
    setError('');
    try {
      await api.acceptInvitation(token);
      notifier.success(t('auth.invite.accepted', { org: inv.orgName }));
      void navigate({ to: '/app' });
    } catch (err) {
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
      subtitle={inv.inviterName ? t('auth.invite.text', { inviter: inv.inviterName, email: inv.email, role }) : t('auth.invite.textNoInviter', { email: inv.email, role })}
    >
      {error && <FormError>{error}</FormError>}
      {status === 'signed-in' && !wrongAccount && (
        <Button size="lg" fullWidth startIcon={Check} loading={busy} onClick={() => void accept()} data-testid="invite-accept">
          {t('auth.invite.accept')}
        </Button>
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
