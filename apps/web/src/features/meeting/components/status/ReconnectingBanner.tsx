import { WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Spinner } from '@/components/ui';

export function ReconnectingBanner() {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-warning px-4 py-2 text-sm font-medium text-black">
      <WifiOff className="size-4" aria-hidden />
      {t('room.reconnecting')}
      <Spinner className="size-4 text-black" />
    </div>
  );
}
