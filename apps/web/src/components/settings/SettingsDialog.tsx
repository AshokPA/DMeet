import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { languages, type Language } from '@dmeet/i18n';
import { DMeetProvider } from '@dmeet/react';
import { Button, Dialog, SegmentedControl, Select, Typography } from '@/components/ui';
import { usePreferences, type ThemePreference } from '@dmeet/shared';
import { dmeet } from '@/lib/dmeet-client';
import { DeviceSelect } from './DeviceSelect';

export interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  /**
   * In a call, switching a device must also switch it in the meeting.
   * Outside a call only the preference is saved.
   */
  onDeviceChange?: (kind: 'microphoneId' | 'cameraId' | 'speakerId', deviceId: string) => void;
}

export function SettingsDialog({ open, onClose, onDeviceChange }: SettingsDialogProps) {
  const { t } = useTranslation();
  const prefs = usePreferences();
  const changeDevice = (kind: 'microphoneId' | 'cameraId' | 'speakerId', id: string) => {
    prefs.setDevice(kind, id);
    onDeviceChange?.(kind, id);
  };
  const supportsSpeaker = 'setSinkId' in HTMLMediaElement.prototype;

  // Own provider: outside a call (home page header) this dialog is the only part that needs the SDK.
  return (
    <DMeetProvider client={dmeet}>
      <Dialog open={open} onClose={onClose} title={t('settings.title')} footer={<Button onClick={onClose}>{t('common.close')}</Button>}>
        <section className="space-y-3">
          <Typography variant="overline">{t('settings.audioVideo')}</Typography>
          <DeviceSelect kind="microphone" value={prefs.microphoneId} onValueChange={(id) => changeDevice('microphoneId', id)} />
          <DeviceSelect kind="camera" value={prefs.cameraId} onValueChange={(id) => changeDevice('cameraId', id)} />
          {supportsSpeaker && <DeviceSelect kind="speaker" value={prefs.speakerId} onValueChange={(id) => changeDevice('speakerId', id)} />}
        </section>

        <section className="space-y-3">
          <Typography variant="overline">{t('settings.appearance')}</Typography>
          <div className="space-y-1.5">
            <Typography variant="label" className="block">
              {t('settings.theme')}
            </Typography>
            <SegmentedControl<ThemePreference>
              label={t('settings.theme')}
              value={prefs.theme}
              onValueChange={prefs.setTheme}
              className="flex w-full"
              segments={[
                { value: 'light', label: t('settings.light'), icon: Sun },
                { value: 'dark', label: t('settings.dark'), icon: Moon },
                { value: 'system', label: t('settings.system'), icon: Monitor },
              ]}
            />
          </div>
          <Select
            label={t('settings.language')}
            value={prefs.language}
            onValueChange={(v) => prefs.setLanguage(v as Language)}
            options={(Object.keys(languages) as Language[]).map((code) => ({
              value: code,
              label: languages[code].nativeLabel,
            }))}
          />
        </section>
      </Dialog>
    </DMeetProvider>
  );
}
