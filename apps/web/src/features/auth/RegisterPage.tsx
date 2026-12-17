import { useState, type FormEvent } from 'react';
import { Link, useRouter } from '@tanstack/react-router';
import { Crown, KeyRound, LogIn, MailCheck, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PASSWORD_MIN_LENGTH } from '@dmeet/contracts';
import { ApiError, roleLabel, useApi, useInvitation, usePreferences, useRegistrationOptions } from '@dmeet/shared';
import { Badge, Button, buttonStyles, Spinner, TextField, Typography } from '@/components/ui';
import { safeRedirect } from '@/lib/redirect';
import { AuthLayout, FormError } from './AuthLayout';
import { InvitationProblem } from './InvitePage';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * /register: accounts start from an invitation link (`?invite=`). Without one, people are told they
 * need an invitation, unless the server runs in open mode.
 */
export function RegisterPage({ redirect, invite }: { redirect?: string; invite?: string }) {
  const { t } = useTranslation();
  const options = useRegistrationOptions();
  const invitation = useInvitation(invite, { retry: false });
  if (invite && invitation.isPending) {
    return (
      <AuthLayout title={t('common.loading')}>
        <Spinner className="mx-auto size-6" />
      </AuthLayout>
    );
  }
  const pending = invitation.data?.status === 'pending' ? invitation.data : null;
  // A token that no longer works: the invitation page explains why.
  if (invite && !pending) return <InvitationProblem preview={invitation.data} />;
  // Unknown mode (the API can't be reached) counts as invite-only.
  if (!pending && options.data?.registration !== 'open') return <InviteOnly redirect={redirect} />;
  return <RegisterForm redirect={redirect} invite={pending ? invite : undefined} />;
}

function InviteOnly({ redirect }: { redirect?: string }) {
  const { t } = useTranslation();
  return (
    <AuthLayout title={t('auth.inviteOnly.title')}>
      <div className="space-y-6" data-testid="register-invite-only">
        <div className="flex items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary-soft-fg">
            <MailCheck className="size-6" aria-hidden />
          </span>
          <Typography variant="description">{t('auth.inviteOnly.text')}</Typography>
        </div>
        <div className="grid gap-3">
          <Link to="/" className={buttonStyles({ size: 'lg', fullWidth: true })} data-testid="register-join-meeting">
            <KeyRound className="size-5" aria-hidden />
            {t('auth.inviteOnly.joinMeeting')}
          </Link>
          <Link to="/login" search={{ redirect }} className={buttonStyles({ variant: 'outline', size: 'lg', fullWidth: true })}>
            <LogIn className="size-5" aria-hidden />
            {t('auth.signIn')}
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}

function RegisterForm({ redirect, invite }: { redirect?: string; invite?: string }) {
  const { t } = useTranslation();
  const { api } = useApi();
  const router = useRouter();
  const invitation = useInvitation(invite, { retry: false });
  const inv = invitation.data?.status === 'pending' ? invitation.data : null;
  const owner = !!inv?.grantsOwner;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // The Super admin confirms (or edits) the name DMeet staff entered.
  const [company, setCompany] = useState(inv?.orgName ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const address = (inv?.email ?? email).trim();
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = t('auth.nameRequired');
    if (!EMAIL.test(address)) next.email = t('auth.emailInvalid');
    if (password.length < PASSWORD_MIN_LENGTH) next.password = t('auth.passwordShort', { min: PASSWORD_MIN_LENGTH });
    if (owner && company.trim().length < 2) next.company = t('errors.invalid-request');
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setError(null);
    try {
      await api.register({
        displayName: name.trim(),
        email: address,
        password,
        // Sent only when edited: the name staff entered stays otherwise.
        companyName: owner && company.trim() !== inv?.orgName ? company.trim() : undefined,
        inviteToken: inv ? invite : undefined,
        locale: usePreferences.getState().language,
      });
      router.history.push(safeRedirect(redirect));
    } catch (err) {
      // The link expired or was replaced while the form was open: show why.
      if (err instanceof ApiError && err.code === 'not-found' && invite) void invitation.refetch();
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={t('auth.registerTitle')}
      subtitle={
        inv
          ? owner
            ? t('auth.ownerInvite.subtitle', { org: inv.orgName })
            : t('auth.invitedAs', { org: inv.orgName, role: roleLabel(inv.roleRef, t) || t('roles.employee') })
          : t('auth.registerSubtitle')
      }
      footer={
        <Typography variant="body-sm" tone="muted">
          {t('auth.haveAccount')}{' '}
          <Link to="/login" search={{ redirect, invite }} className="font-semibold text-primary hover:underline">
            {t('auth.signIn')}
          </Link>
        </Typography>
      }
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        {owner && (
          <Badge tone="accent" data-testid="register-owner-badge">
            <Crown aria-hidden />
            {t('auth.ownerInvite.badge')}
          </Badge>
        )}
        {owner && (
          <TextField
            label={t('auth.ownerInvite.nameLabel')}
            autoComplete="organization"
            value={company}
            maxLength={80}
            onChange={(e) => setCompany(e.target.value)}
            hint={t('auth.ownerInvite.nameHint')}
            error={errors.company}
            dir="auto"
            data-testid="register-company-name"
          />
        )}
        <TextField
          label={t('auth.displayName')}
          autoComplete="name"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
          autoFocus
          data-testid="register-name"
        />
        <TextField
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          placeholder={t('auth.emailPlaceholder')}
          value={inv?.email ?? email}
          readOnly={!!inv}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
          dir="ltr"
          data-testid="register-email"
        />
        <TextField
          label={t('auth.password')}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={t('auth.passwordHint', { min: PASSWORD_MIN_LENGTH })}
          error={errors.password}
          data-testid="register-password"
        />
        {error !== null && <FormError error={error} />}
        <Button type="submit" size="lg" fullWidth startIcon={UserPlus} loading={busy} data-testid="register-submit">
          {t('auth.signUp')}
        </Button>
      </form>
    </AuthLayout>
  );
}
