import { useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Keyboard } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, TextField } from '@/components/ui';
import { isValidMeetingCode, parseMeetingCode } from '@dmeet/shared';

/** "Enter a code or link" + Join. */
export function JoinByCodeForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const code = parseMeetingCode(value);
    if (!isValidMeetingCode(code)) return setError(t('home.invalidCode'));
    void navigate({ to: '/$meetingId', params: { meetingId: code } });
  };

  return (
    <form onSubmit={submit} className="flex flex-1 items-start gap-2">
      <TextField
        label={t('home.joinLabel')}
        hideLabel
        startIcon={Keyboard}
        placeholder={t('home.joinPlaceholder')}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setError('');
        }}
        error={error}
        containerClassName="flex-1 min-w-0"
        className="h-12"
        autoComplete="off"
      />
      <Button type="submit" variant="ghost" size="lg" disabled={!value.trim()} className="text-primary">
        {t('home.join')}
      </Button>
    </form>
  );
}
