import { useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { MeetingDto, MeetingSettingsPatch } from '@dmeet/contracts';
import { useCreateMeeting, useErrorMessage, useMeetingDefaults, useNotifier, useUpdateMeeting } from '@dmeet/shared';
import { Button, Dialog, Select, TextArea, TextField, Typography } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';
import { InviteesField } from '@/features/meeting-setup/InviteesField';
import { MeetingOptionsForm } from '@/features/meeting-setup/MeetingOptionsForm';
import { PasscodeField, passcodeError } from '@/features/meeting-setup/PasscodeField';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180];
const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** The next half hour, at least 10 minutes from now. */
function nextSlot(): Date {
  const d = new Date(Date.now() + 10 * 60_000);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  return d;
}

export interface MeetingDialogProps {
  open: boolean;
  onClose: () => void;
  /** Edit this meeting; otherwise schedule a new one. */
  meeting?: MeetingDto;
  onSaved?: (meeting: MeetingDto) => void;
}

/** Schedule a meeting, or edit one: time, passcode, co-hosts, invitees and meeting options. */
export function MeetingDialog({ open, onClose, meeting, onSaved }: MeetingDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} title={meeting ? t('schedule.editTitle') : t('schedule.createTitle')} className="max-h-[90dvh] max-w-xl overflow-y-auto">
      {open && <MeetingForm meeting={meeting} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function MeetingForm({ meeting, onClose, onSaved }: Omit<MeetingDialogProps, 'open'>) {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const base = useMeetingDefaults();
  const start = meeting?.startAt ? new Date(meeting.startAt) : nextSlot();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const [title, setTitle] = useState(meeting?.title ?? '');
  const [description, setDescription] = useState(meeting?.description ?? '');
  const [date, setDate] = useState(localDate(start));
  const [time, setTime] = useState(localTime(start));
  const [duration, setDuration] = useState(String(meeting?.durationMin ?? 30));
  const [passcode, setPasscode] = useState(meeting?.passcode ?? '');
  const [cohosts, setCohosts] = useState(meeting?.cohosts.map((c) => c.email).join(', ') ?? '');
  const [invitees, setInvitees] = useState<string[]>(meeting?.invitees.map((i) => i.email) ?? []);
  const [settings, setSettings] = useState<MeetingSettingsPatch>(meeting?.settings ?? {});
  // Creating: the options are shown open, as on every create path. Editing: behind a toggle.
  const [showOptions, setShowOptions] = useState(!meeting);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // A meeting for later (scheduled, no time) is edited without date and time.
  const scheduled = !meeting || (meeting.type === 'scheduled' && !!meeting.startAt);

  // One key for every try of this create: a retry after a lost answer can't make a second meeting.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const done = (saved: MeetingDto) => {
    notifier.success(meeting ? t('portal.saved') : t('meetings.created'));
    onSaved?.(saved);
    onClose?.();
  };
  const create = useCreateMeeting({ onSuccess: done });
  const update = useUpdateMeeting(meeting?.id ?? '', { onSuccess: done });
  const save = meeting ? update : create;

  const send = () => {
    const startAt = scheduled ? new Date(`${date}T${time}`).toISOString() : undefined;
    const common = {
      title: title.trim(),
      description: description.trim() || undefined,
      durationMin: Number(duration),
      timezone,
      passcode: passcode.trim() || null,
      settings,
      cohosts: cohosts
        .split(/[,\s;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
      invitees,
    };
    if (meeting) update.mutate({ ...common, description: common.description ?? null, startAt: startAt ?? meeting.startAt, updatedAt: meeting.updatedAt });
    else create.mutate({ body: { ...common, type: 'scheduled', startAt }, idempotencyKey });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!title.trim()) next.title = t('schedule.titleRequired');
    if (passcodeError(passcode)) next.passcode = t('schedule.passcodeInvalid');
    if (scheduled && !meeting && new Date(`${date}T${time}`).getTime() < Date.now() - 60_000) next.time = t('schedule.inPast');
    setErrors(next);
    if (!Object.keys(next).length) send();
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate data-testid="meeting-form">
      <TextField
        label={t('schedule.title')}
        placeholder={t('schedule.titlePlaceholder')}
        value={title}
        maxLength={120}
        onChange={(e) => setTitle(e.target.value)}
        error={errors.title}
        autoFocus
        data-testid="meeting-title"
      />
      {scheduled && (
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={t('schedule.date')} type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="meeting-date" />
          <TextField label={t('schedule.time')} type="time" value={time} onChange={(e) => setTime(e.target.value)} error={errors.time} data-testid="meeting-time" />
          <Select
            label={t('schedule.duration')}
            value={duration}
            onValueChange={setDuration}
            options={DURATIONS.map((m) => ({ value: String(m), label: t('meetings.minutes', { count: m }) }))}
          />
        </div>
      )}
      {scheduled && (
        <Typography variant="caption" className="block" dir="auto">
          {t('schedule.timezone', { tz: timezone })}
        </Typography>
      )}
      <TextArea
        label={t('schedule.description')}
        placeholder={t('schedule.descriptionPlaceholder')}
        value={description}
        maxLength={2000}
        onChange={(e) => setDescription(e.target.value)}
      />
      <PasscodeField value={passcode} onChange={setPasscode} error={errors.passcode} />
      <TextField
        label={t('schedule.cohosts')}
        hint={t('schedule.cohostsHint')}
        value={cohosts}
        onChange={(e) => setCohosts(e.target.value)}
        dir="ltr"
        data-testid="meeting-cohosts"
      />
      <InviteesField value={invitees} onChange={setInvitees} />
      <Button variant="ghost" size="sm" endIcon={showOptions ? ChevronUp : ChevronDown} onClick={() => setShowOptions(!showOptions)} data-testid="toggle-options">
        {showOptions ? t('schedule.hideOptions') : t('schedule.showOptions')}
      </Button>
      {showOptions && <MeetingOptionsForm value={settings} base={base} onChange={setSettings} />}
      {save.isError && <FormError>{errorMessage(save.error)}</FormError>}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending} data-testid="meeting-save">
          {meeting ? t('schedule.save') : t('schedule.create')}
        </Button>
      </div>
    </form>
  );
}
