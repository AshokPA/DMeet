import { useState, type FormEvent } from 'react';
import { Link, useRouter } from '@tanstack/react-router';
import { LogIn } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApi, useRegistrationOptions } from '@dmeet/shared';
import { Button, TextField, Typography } from '@/components/ui';
import { safeRedirect } from '@/lib/redirect';
import { AuthLayout, FormError } from './AuthLayout';

export function LoginPage({ redirect, invite }: { redirect?: string; invite?: string }) {
  const { t } = useTranslation();
  const { api } = useApi();
  const router = useRouter();
  // Without an invitation there is no account to create (unless the server is in open mode).
  const openSignUp = useRegistrationOptions().data?.registration === 'open' || !!invite;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.login({ email: email.trim(), password });
      router.history.push(invite ? `/invite/${invite}` : safeRedirect(redirect));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={t('auth.loginTitle')}
      subtitle={t('auth.loginSubtitle')}
      footer={
        openSignUp ? (
          <Typography variant="body-sm" tone="muted">
            {t('auth.noAccount')}{' '}
            <Link to="/register" search={{ redirect, invite }} className="font-semibold text-primary hover:underline">
              {t('auth.signUp')}
            </Link>
          </Typography>
        ) : (
          <Typography variant="body-sm" tone="muted" data-testid="login-invite-hint">
            {t('auth.inviteOnly.loginHint')}
          </Typography>
        )
      }
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <TextField
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          placeholder={t('auth.emailPlaceholder')}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoFocus
          required
          data-testid="login-email"
          dir="ltr"
        />
        <TextField
          label={t('auth.password')}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          data-testid="login-password"
        />
        <div className="text-end">
          <Link to="/forgot-password" state={{ email: email.trim() || undefined }} className="text-sm font-semibold text-primary hover:underline" data-testid="forgot-link">
            {t('forgot.link')}
          </Link>
        </div>
        {error !== null && <FormError error={error} />}
        <Button type="submit" size="lg" fullWidth startIcon={LogIn} loading={busy} disabled={!email || !password} data-testid="login-submit">
          {t('auth.signIn')}
        </Button>
      </form>
    </AuthLayout>
  );
}
