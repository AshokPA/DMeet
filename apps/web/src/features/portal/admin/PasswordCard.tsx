import { useRef, useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PASSWORD_MIN_LENGTH } from '@dmeet/contracts';
import { useAuth, useChangePassword, useNotifier } from '@dmeet/shared';
import { Button, Card, TextField, Typography } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';
import { NewPasswordFields, newPasswordProblems, type NewPassword, type NewPasswordErrors } from '@/features/auth/NewPasswordFields';

const EMPTY: NewPassword = { value: '', again: '' };

/** Change your password: the current one, then the new one twice. Signs out your other devices. */
export function PasswordCard() {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const email = useAuth((s) => s.me?.user.email ?? '');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState(EMPTY);
  const [errors, setErrors] = useState<NewPasswordErrors & { current?: string }>({});
  const currentRef = useRef<HTMLInputElement>(null);
  const firstRef = useRef<HTMLInputElement>(null);
  const secondRef = useRef<HTMLInputElement>(null);
  const change = useChangePassword({
    onSuccess: () => {
      setCurrent('');
      setNext(EMPTY);
      notifier.success(t('password.changed'));
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problems = newPasswordProblems(next);
    const found = {
      current: current ? undefined : t('password.currentRequired'),
      value: problems.value && t(problems.value, { min: PASSWORD_MIN_LENGTH }),
      again: problems.again && t(problems.again),
    };
    setErrors(found);
    const first = found.current ? currentRef : found.value ? firstRef : found.again ? secondRef : null;
    if (first) return first.current?.focus();
    change.mutate({ currentPassword: current, newPassword: next.value });
  };

  return (
    <Card className="space-y-4 p-5 shadow-none" data-testid="password-card">
      <div className="space-y-1">
        <Typography variant="title">{t('password.title')}</Typography>
        <Typography variant="description">{t('password.text')}</Typography>
      </div>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {/* For password managers: which account the new password belongs to. */}
        <input type="text" autoComplete="username" value={email} readOnly hidden />
        <TextField
          ref={currentRef}
          label={t('password.current')}
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          error={errors.current}
          data-testid="current-password"
        />
        <NewPasswordFields password={next} onChange={setNext} errors={errors} firstRef={firstRef} secondRef={secondRef} />
        {change.isError && <FormError error={change.error} />}
        <Button type="submit" startIcon={KeyRound} loading={change.isPending} data-testid="change-password">
          {t('password.change')}
        </Button>
      </form>
    </Card>
  );
}
