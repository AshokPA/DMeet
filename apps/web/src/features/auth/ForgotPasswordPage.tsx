import { useState, type FormEvent } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { LogIn, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ApiError, useForgotPassword, useResetAvailable } from '@dmeet/shared';
import { Button, buttonStyles, Spinner, TextField, Typography } from '@/components/ui';
import { AuthLayout, FormError } from './AuthLayout';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** The email typed on the sign-in page. Not in the address: addresses are kept and shared. */
    email?: string;
  }
}

/** /forgot-password: ask for a reset link. The answer never says whether the email has an account. */
export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const typed = useLocation({ select: (l) => l.state.email });
  const [email, setEmail] = useState(typed ?? '');
  const available = useResetAvailable();
  const forgot = useForgotPassword();
  const emailDown = forgot.error instanceof ApiError && forgot.error.code === 'service-unavailable';
  const state = available.data === false || emailDown ? 'unavailable' : forgot.isSuccess ? 'sent' : 'form';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (email.trim()) forgot.mutate(email.trim());
  };
  const back = (
    <Link to="/login" className="text-sm font-semibold text-fg underline underline-offset-4">
      {t('forgot.back')}
    </Link>
  );

  if (available.isPending) {
    return (
      <AuthLayout title={t('forgot.title')}>
        <Spinner className="mx-auto size-6" />
      </AuthLayout>
    );
  }
  if (state === 'unavailable') {
    return (
      <AuthLayout title={t('forgot.unavailableTitle')} state={state}>
        <div className="space-y-4" data-testid="forgot-unavailable">
          <Typography variant="description">{t('forgot.unavailable')}</Typography>
          <Link to="/login" className={buttonStyles({ variant: 'outline', fullWidth: true })}>
            <LogIn className="size-5" aria-hidden />
            {t('forgot.back')}
          </Link>
        </div>
      </AuthLayout>
    );
  }
  if (state === 'sent') {
    return (
      <AuthLayout title={t('forgot.sentTitle')} state={state} footer={back}>
        <div className="space-y-4" data-testid="forgot-sent">
          <Typography variant="description">{t('forgot.sentText', { email: `\u2068${forgot.variables}\u2069` })}</Typography>
          <Button variant="outline" fullWidth onClick={() => forgot.reset()}>
            {t('forgot.otherEmail')}
          </Button>
        </div>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title={t('forgot.title')} subtitle={t('forgot.subtitle')} state={state} footer={back}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <TextField
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          placeholder={t('auth.emailPlaceholder')}
          value={email}
          maxLength={254}
          onChange={(e) => setEmail(e.target.value)}
          autoFocus
          dir="ltr"
          data-testid="forgot-email"
        />
        {forgot.isError && <FormError error={forgot.error} />}
        <Button type="submit" size="lg" fullWidth startIcon={Send} loading={forgot.isPending} disabled={!email.trim()} data-testid="forgot-submit">
          {t('forgot.send')}
        </Button>
      </form>
    </AuthLayout>
  );
}
