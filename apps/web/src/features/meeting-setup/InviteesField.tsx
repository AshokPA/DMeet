import { useId, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MAX_INVITEES } from '@dmeet/contracts';
import { useAuth, useCan, useDebouncedValue, useMembers } from '@dmeet/shared';
import { Typography } from '@/components/ui';
import { fieldStyles } from '@/components/ui/TextField';
import { cn } from '@/lib/cn';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface InviteesFieldProps {
  value: string[];
  onChange: (emails: string[]) => void;
  error?: string;
}

/**
 * "Invite people": emails as chips. Type or paste and press Enter (or a comma); people in the active
 * company are suggested when you may see the directory.
 */
export function InviteesField({ value, onChange, error }: InviteesFieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const can = useCan();
  const me = useAuth((s) => s.me)!;
  const company = me.memberships.find((m) => m.orgId === me.activeOrgId)?.orgType === 'company';
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState('');
  const q = useDebouncedValue(draft.trim());
  const members = useMembers(me.activeOrgId ?? '', q, { enabled: company && can('members.view') && q.length >= 2 });
  const suggestions = q.length >= 2 ? members.items.filter((m) => m.status === 'active' && !value.includes(m.email) && m.userId !== me.user.id).slice(0, 5) : [];

  const add = (raw: string) => {
    const emails = raw
      .split(/[,\s;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const bad = emails.find((e) => !EMAIL.test(e));
    const next = [...new Set([...value, ...emails.filter((e) => EMAIL.test(e))])];
    if (next.length > MAX_INVITEES) {
      setProblem(t('invitees.tooMany', { max: MAX_INVITEES }));
      return;
    }
    setProblem(bad ? t('invitees.invalid', { email: bad }) : '');
    onChange(next);
    setDraft(bad ?? '');
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'Enter' || e.key === ',') && draft.trim()) {
      e.preventDefault();
      add(draft);
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  };
  const message = error || problem;

  return (
    <div className="space-y-1.5">
      <Typography as="label" htmlFor={id} variant="label" className="block">
        {t('invitees.label')}
      </Typography>
      <div className={cn(fieldStyles, 'flex h-auto min-h-11 flex-wrap items-center gap-1.5 py-1.5', message && 'border-danger')}>
        {value.map((email) => (
          <span
            key={email}
            className="inline-flex animate-enter items-center gap-1 rounded-full bg-primary-soft py-0.5 pe-1 ps-2.5 text-xs font-medium text-primary-soft-fg"
            data-testid="invitee-chip"
          >
            <span dir="ltr">{email}</span>
            <button
              type="button"
              aria-label={t('invitees.remove', { email })}
              onClick={() => onChange(value.filter((e) => e !== email))}
              className="rounded-full p-0.5 hover:bg-primary/15"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => draft.trim() && add(draft)}
          placeholder={value.length ? '' : t('invitees.placeholder')}
          aria-describedby={`${id}-hint`}
          aria-invalid={!!message || undefined}
          className="min-w-40 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-subtle"
          dir="ltr"
          data-testid="meeting-invitees"
        />
      </div>
      {!!suggestions.length && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('invitees.suggestions')}>
          {suggestions.map((m) => (
            <button
              key={m.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(m.email)}
              className="rounded-full border border-border px-2.5 py-1 text-xs text-fg-muted transition-colors hover:bg-surface-muted hover:text-fg"
              data-testid="invitee-suggestion"
            >
              <span dir="auto">{m.displayName}</span> · <span dir="ltr">{m.email}</span>
            </button>
          ))}
        </div>
      )}
      <Typography id={`${id}-hint`} variant="caption" tone={message ? 'danger' : undefined} className="block">
        {message || t('invitees.hint')}
      </Typography>
    </div>
  );
}
