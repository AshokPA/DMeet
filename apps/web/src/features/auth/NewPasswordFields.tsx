import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { PASSWORD_MIN_LENGTH } from '@dmeet/contracts';
import { TextField } from '@/components/ui';

export interface NewPassword {
  value: string;
  again: string;
}
export type NewPasswordErrors = { value?: string; again?: string };

/** A new password typed twice (a typing mistake would lock someone out), with the rule as its hint. */
export function NewPasswordFields({
  password,
  onChange,
  errors,
  firstRef,
  secondRef,
  autoFocus,
}: {
  password: NewPassword;
  onChange: (next: NewPassword) => void;
  errors: NewPasswordErrors;
  firstRef: RefObject<HTMLInputElement | null>;
  secondRef: RefObject<HTMLInputElement | null>;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      <TextField
        ref={firstRef}
        label={t('password.new')}
        type="password"
        autoComplete="new-password"
        value={password.value}
        onChange={(e) => onChange({ ...password, value: e.target.value })}
        hint={t('password.hint', { min: PASSWORD_MIN_LENGTH })}
        error={errors.value}
        autoFocus={autoFocus}
        data-testid="new-password"
      />
      <TextField
        ref={secondRef}
        label={t('password.again')}
        type="password"
        autoComplete="new-password"
        value={password.again}
        onChange={(e) => onChange({ ...password, again: e.target.value })}
        error={errors.again}
        data-testid="new-password-again"
      />
    </>
  );
}

/** What is wrong with the two fields, as the keys to show ({} when nothing is). The API checks again. */
export function newPasswordProblems({ value, again }: NewPassword): { value?: 'auth.passwordShort'; again?: 'password.mismatch' } {
  if (value.length < PASSWORD_MIN_LENGTH) return { value: 'auth.passwordShort' };
  return value === again ? {} : { again: 'password.mismatch' };
}
