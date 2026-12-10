import { useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Check, Link2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { MeetingDto, MeetingSettingsPatch } from '@dmeet/contracts';
import {
  useAuth,
  useCreateMeeting,
  useCreatesInPersonalWorkspace,
  useErrorMessage,
  useMeetingDefaults,
  useNotifier,
  useStartInstantMeeting,
  useUpdatePersonalRoom,
} from '@dmeet/shared';
import { Button, Dialog, TextField, Typography } from '@/components/ui';
import { FormError } from '@/features/auth/AuthLayout';
import { useCopy } from '@/hooks/use-copy';
import { shareLink } from '@/lib/links';
import { MeetingOptionsForm } from './MeetingOptionsForm';
import { PasscodeField, passcodeError } from './PasscodeField';

export type MeetingSetupMode = 'instant' | 'later' | 'personal_room';

export interface MeetingSetupDialogProps {
  open: boolean;
  onClose: () => void;
  mode: MeetingSetupMode;
  /** The personal room to edit (mode `personal_room`). */
  room?: MeetingDto;
}

const TITLES = { instant: 'meetingSetup.instantTitle', later: 'meetingSetup.laterTitle', personal_room: 'meetingSetup.personalRoomTitle' } as const;

/**
 * The full meeting options before a meeting is made, like Zoom: start an instant meeting, create a
 * link for later, or change the personal room. The options are shown open, starting from the saved
 * defaults of where the meeting is created; only what the person changes is sent.
 */
export function MeetingSetupDialog({ open, onClose, mode, room }: MeetingSetupDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} title={t(TITLES[mode])} className="max-h-[90dvh] max-w-xl overflow-y-auto">
      {open && <SetupForm mode={mode} room={room} onClose={onClose} />}
    </Dialog>
  );
}

function SetupForm({ mode, room, onClose }: { mode: MeetingSetupMode; room?: MeetingDto; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  const name = useAuth((s) => s.me?.user.displayName ?? '');
  const inWorkspace = useCreatesInPersonalWorkspace();
  const defaults = useMeetingDefaults({ personalWorkspace: inWorkspace });
  const editingRoom = mode === 'personal_room' && !!room;
  // A personal room shows what it has now; a new meeting starts from the saved defaults.
  const base = editingRoom ? room.effectiveSettings : defaults;

  const [title, setTitle] = useState('');
  const [passcode, setPasscode] = useState(room?.passcode ?? '');
  const [settings, setSettings] = useState<MeetingSettingsPatch>({});
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<MeetingDto | null>(null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const go = (m: MeetingDto) => void navigate({ to: '/$meetingId', params: { meetingId: m.code } });
  const instant = useStartInstantMeeting({ onSuccess: go });
  const later = useCreateMeeting({ onSuccess: setCreated });
  const saveRoom = useUpdatePersonalRoom({
    onSuccess: () => {
      notifier.success(t('meetings.personalRoom.saved'));
      onClose();
    },
  });
  const action = mode === 'instant' ? instant : mode === 'later' ? later : saveRoom;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const invalid = passcodeError(passcode);
    setError(invalid);
    if (invalid) return;
    const code = passcode.trim() || null;
    if (mode === 'instant') instant.mutate({ title, settings, passcode: code });
    else if (mode === 'later')
      later.mutate({
        body: { type: 'scheduled', title: title.trim() || t('meetings.laterTitle', { name }), passcode: code, settings, inPersonalWorkspace: inWorkspace || undefined },
        idempotencyKey,
      });
    else if (room) saveRoom.mutate({ passcode: code, settings: { ...room.settings, ...settings }, updatedAt: room.updatedAt });
  };

  if (created) return <LinkReady meeting={created} onJoin={() => go(created)} />;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate data-testid="meeting-setup">
      {mode !== 'personal_room' && (
        <TextField
          label={t('meetingSetup.titleLabel')}
          placeholder={mode === 'instant' ? t('meetings.instantTitle', { name }) : t('meetings.laterTitle', { name })}
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          data-testid="setup-title"
        />
      )}
      {inWorkspace && mode !== 'personal_room' && (
        <Typography variant="caption" className="block">
          {t('meetingSetup.inWorkspace')}
        </Typography>
      )}
      <PasscodeField value={passcode} onChange={setPasscode} error={error ? t('schedule.passcodeInvalid') : undefined} />
      <MeetingOptionsForm value={settings} base={base} onChange={setSettings} personalRoom={mode === 'personal_room'} />
      {action.isError && <FormError>{errorMessage(action.error)}</FormError>}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={action.isPending} data-testid="setup-submit">
          {mode === 'instant' ? t('meetingSetup.startNow') : mode === 'later' ? t('meetingSetup.createLink') : t('meetingSetup.save')}
        </Button>
      </div>
    </form>
  );
}

/** After "Create link": the link to share, with Copy and Join now. */
function LinkReady({ meeting, onJoin }: { meeting: MeetingDto; onJoin: () => void }) {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const { copy, copied } = useCopy();
  const link = shareLink(meeting.code);
  return (
    <div className="space-y-4" data-testid="link-ready">
      <div className="space-y-1">
        <Typography variant="title">{t('meetingSetup.linkReady')}</Typography>
        <Typography variant="description">{t('meetingSetup.linkReadyText')}</Typography>
      </div>
      <TextField label={t('meetings.link')} value={link} readOnly dir="ltr" onFocus={(e) => e.target.select()} data-testid="later-link" />
      <div className="flex justify-end gap-2">
        <Button variant="outline" startIcon={copied ? Check : Link2} onClick={() => void copy(link).then(() => notifier.success(t('meetings.linkCopied')))}>
          {copied ? t('common.copied') : t('common.copy')}
        </Button>
        <Button onClick={onJoin} data-testid="later-join">
          {t('meetingSetup.joinNow')}
        </Button>
      </div>
    </div>
  );
}
