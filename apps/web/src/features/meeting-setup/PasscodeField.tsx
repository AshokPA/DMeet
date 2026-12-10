import { useTranslation } from 'react-i18next';
import { TextField } from '@/components/ui';

/** What the API accepts as a meeting passcode. */
export const PASSCODE = /^[A-Za-z0-9]{4,10}$/;

/** The error key for a passcode the API would refuse; empty is fine (no passcode). */
export const passcodeError = (value: string) => (value.trim() && !PASSCODE.test(value.trim()) ? 'schedule.passcodeInvalid' : null);

/** The optional meeting passcode, on every create path and in the personal room's settings. */
export function PasscodeField({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string }) {
  const { t } = useTranslation();
  return (
    <TextField
      label={t('schedule.passcode')}
      hint={t('schedule.passcodeHint')}
      value={value}
      maxLength={10}
      onChange={(e) => onChange(e.target.value)}
      error={error}
      dir="ltr"
      autoComplete="off"
      data-testid="meeting-passcode"
    />
  );
}
