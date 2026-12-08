import { useTranslation } from 'react-i18next';
import type { MeetingSettings, MeetingSettingsPatch } from '@dmeet/contracts';
import { Select, Switch, TextField } from '@/components/ui';

/**
 * The v1 meeting options. `value` holds only what is set here; `base` is what applies otherwise
 * (company defaults for a meeting, platform defaults for the company).
 */
export function MeetingOptionsForm({ value, base, onChange }: { value: MeetingSettingsPatch; base: MeetingSettings; onChange: (value: MeetingSettingsPatch) => void }) {
  const { t } = useTranslation();
  const v: MeetingSettings = { ...base, ...value };
  const set = <K extends keyof MeetingSettings>(key: K, next: MeetingSettings[K]) => onChange({ ...value, [key]: next });

  return (
    <div className="space-y-4" data-testid="meeting-options">
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t('meetingOptions.whoCanJoin')}
          value={v.whoCanJoin}
          onValueChange={(x) => set('whoCanJoin', x as MeetingSettings['whoCanJoin'])}
          options={(['anyone', 'signed_in', 'company'] as const).map((o) => ({ value: o, label: t(`meetingOptions.whoCanJoinOption.${o}`) }))}
          data-testid="option-whoCanJoin"
        />
        <Select
          label={t('meetingOptions.screenShare')}
          value={v.screenShare}
          onValueChange={(x) => set('screenShare', x as MeetingSettings['screenShare'])}
          options={(['everyone', 'hosts'] as const).map((o) => ({ value: o, label: t(`meetingOptions.screenShareOption.${o}`) }))}
        />
      </div>
      <Switch label={t('meetingOptions.waitingRoom')} description={t('meetingOptions.waitingRoomHint')} checked={v.waitingRoom} onCheckedChange={(x) => set('waitingRoom', x)} />
      {v.waitingRoom && (
        <Select
          label={t('meetingOptions.lobbyBypass')}
          value={v.lobbyBypass}
          onValueChange={(x) => set('lobbyBypass', x as MeetingSettings['lobbyBypass'])}
          options={(['organizers', 'company', 'everyone'] as const).map((o) => ({ value: o, label: t(`meetingOptions.lobbyBypassOption.${o}`) }))}
        />
      )}
      <Switch
        label={t('meetingOptions.joinBeforeHost')}
        description={t('meetingOptions.joinBeforeHostHint')}
        checked={v.joinBeforeHost}
        onCheckedChange={(x) => set('joinBeforeHost', x)}
      />
      <Switch label={t('meetingOptions.muteOnEntry')} checked={v.muteOnEntry} onCheckedChange={(x) => set('muteOnEntry', x)} />
      <Switch label={t('meetingOptions.videoOffOnEntry')} checked={v.videoOffOnEntry} onCheckedChange={(x) => set('videoOffOnEntry', x)} />
      <Switch label={t('meetingOptions.chat')} checked={v.chat} onCheckedChange={(x) => set('chat', x)} />
      <Switch label={t('meetingOptions.reactions')} checked={v.reactions} onCheckedChange={(x) => set('reactions', x)} />
      <TextField
        label={t('meetingOptions.maxParticipants')}
        type="number"
        min={2}
        max={500}
        value={v.maxParticipants}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isInteger(n) && n >= 2 && n <= 500) set('maxParticipants', n);
        }}
        containerClassName="max-w-40"
      />
    </div>
  );
}
