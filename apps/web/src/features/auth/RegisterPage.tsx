import { useState, type FormEvent } from 'react';
import { Link, useRouter } from '@tanstack/react-router';
import { UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ApiError, useApi, useErrorMessage, useInvitation } from '@dmeet/shared';
import { Button, TextField, Typography } from '@/components/ui';
import { safeRedirect } from '@/lib/redirect';
import { AuthLayout, FormError } from './AuthLayout';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RegisterPage({ redirect, invite }: { redirect?: string; invite?: string }) {
  const { t } = useTranslation();
  const { api } = useApi();
  const router = useRouter();
  const errorMessage = useErrorMessage();
  // Signing up from an invitation: the email is fixed and no company is created.
  const invitation = useInvitation(invite);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [company, setCompany] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const invitedEmail = invitation.data?.status === 'pending' ? invitation.data.email : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const address = (invitedEmail ?? email).trim();
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = t('auth.nameRequired');
    if (!EMAIL.test(address)) next.email = t('auth.emailInvalid');
    if (password.length < 8) next.password = t('auth.passwordShort');
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setError('');
    try {
      await api.register({
        displayName: name.trim(),
        email: address,
        password,
        companyName: invitedEmail ? undefined : company.trim() || undefined,
        inviteToken: invitedEmail ? invite : undefined,
      });
      router.history.push(safeRedirect(redirect));
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'conflict' ? t('auth.accountExists') : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={t('auth.registerTitle')}
      subtitle={invitation.data && invitedEmail ? t('auth.invitedAs', { org: invitation.data.orgName, role: t(`roles.${invitation.data.role}`) }) : t('auth.registerSubtitle')}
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
          value={invitedEmail ?? email}
          readOnly={!!invitedEmail}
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
          hint={t('auth.passwordHint')}
          error={errors.password}
          data-testid="register-password"
        />
        {!invitedEmail && (
          <TextField
            label={t('auth.companyName')}
            autoComplete="organization"
            value={company}
            maxLength={80}
            onChange={(e) => setCompany(e.target.value)}
            hint={t('auth.companyNameHint')}
            data-testid="register-company"
          />
        )}
        {error && <FormError>{error}</FormError>}
        <Button type="submit" size="lg" fullWidth startIcon={UserPlus} loading={busy} data-testid="register-submit">
          {t('auth.signUp')}
        </Button>
      </form>
    </AuthLayout>
  );
}
