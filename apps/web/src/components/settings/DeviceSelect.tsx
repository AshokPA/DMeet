import { Camera, Mic, Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Select } from '@/components/ui';
import { useDevices } from '@/hooks/use-devices';

type Kind = 'microphone' | 'camera' | 'speaker';

const ICONS = { microphone: Mic, camera: Camera, speaker: Volume2 };

export interface DeviceSelectProps {
  kind: Kind;
  value: string;
  onValueChange: (deviceId: string) => void;
  hideLabel?: boolean;
  className?: string;
}

/** Pick a microphone, camera or speaker. '' means the system default. */
export function DeviceSelect({ kind, value, onValueChange, hideLabel, className }: DeviceSelectProps) {
  const { t } = useTranslation();
  const { data } = useDevices();
  const list = data ? { microphone: data.microphones, camera: data.cameras, speaker: data.speakers }[kind] : [];
  const kindLabel = t(`devices.${kind}`);
  const options = [
    { value: '', label: t('devices.default') },
    ...list
      .filter((d) => d.deviceId && d.deviceId !== 'default')
      .map((d, i) => ({ value: d.deviceId, label: d.label || t('devices.unnamed', { kind: kindLabel, index: i + 1 }) })),
  ];
  return (
    <Select
      label={kindLabel}
      hideLabel={hideLabel}
      startIcon={ICONS[kind]}
      value={options.some((o) => o.value === value) ? value : ''}
      options={options}
      onValueChange={onValueChange}
      containerClassName={className}
    />
  );
}
