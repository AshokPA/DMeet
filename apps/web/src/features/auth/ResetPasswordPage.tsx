import { useRef, useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { KeyRound, LogIn, MailQuestion } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PASSWORD_MIN_LENGTH } from '@dmeet/contracts';
import { ApiError, useResetPassword } from '@dmeet/shared';
import { Button, buttonStyles, Typography } from '@/components/ui';
import { AuthLayout, FormError } from './AuthLayout';
import { NewPasswordFields, newPasswordProblems, type NewPassword, type NewPasswordErrors } from './NewPasswordFields';

/**
 * /reset-password#token=…: choose a new password with an emailed link. The token is sent only when the
 * form is, so a mail scanner that opens the link doesn't use it up.
 */
export function ResetPasswordPage({ token }: { token: string }) {
  const { t } = useTranslation();
  const [next, setNext] = useState<NewPassword>({ value: '', again: '' });
  const [errors, setErrors] = useState<NewPasswordErrors>({});
  const firstRef = useRef<HTMLInputElement>(null);
  const secondRef = useRef<HTMLInputElement>(null);
  const reset = useResetPassword();
  // Anything too short can't be a token (a link cut off by a mail app).
  const badLink = token.length < 20 || (reset.error instanceof ApiError && reset.error.code === 'not-found');
  const state = reset.isSuccess ? 'done' : badLink ? 'invalid' : 'form';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problems = newPasswordProblems(next);
    setErrors({ value: problems.value && t(problems.value, { min: PASSWORD_MIN_LENGTH }), again: problems.again && t(problems.again) });
    if (problems.value) return firstRef.current?.focus();
    if (problems.again) return secondRef.current?.focus();
    reset.mutate({ token, newPassword: next.value });
  };

  if (state === 'done') {
    return (
      <AuthLayout title={t('reset.doneTitle')} state={state}>
        <div className="space-y-4" data-testid="reset-done">
          <Typography variant="description">{t('reset.done')}</Typography>
          <Link to="/login" className={buttonStyles({ fullWidth: true })} data-testid="reset-sign-in">
            <LogIn className="size-5" aria-hidden />
            {t('auth.signIn')}
          </Link>
        </div>
      </AuthLayout>
    );
  }
  if (state === 'invalid') {
    return (
      <AuthLayout title={t('reset.invalidTitle')} state={state}>
        <div className="space-y-4" data-testid="reset-invalid">
          <Typography variant="description">{t('reset.invalid')}</Typography>
          <Link to="/forgot-password" className={buttonStyles({ fullWidth: true })}>
            <MailQuestion className="size-5" aria-hidden />
            {t('reset.newLink')}
          </Link>
        </div>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title={t('reset.title')} subtitle={t('reset.subtitle')} state={state}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <NewPasswordFields password={next} onChange={setNext} errors={errors} firstRef={firstRef} secondRef={secondRef} autoFocus />
        {reset.isError && <FormError error={reset.error} />}
        <Button type="submit" size="lg" fullWidth startIcon={KeyRound} loading={reset.isPending} data-testid="reset-submit">
          {t('reset.save')}
        </Button>
      </form>
    </AuthLayout>
  );
}
