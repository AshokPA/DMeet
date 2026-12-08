import { Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui';
import { useResolvedTheme } from '@/hooks/use-theme';
import { usePreferences } from '@dmeet/shared';

/** Switches between light and dark. (System is available in Settings.) */
export function ThemeToggle({ tooltipSide = 'bottom' }: { tooltipSide?: 'top' | 'bottom' }) {
  const { t } = useTranslation();
  const resolved = useResolvedTheme();
  const setTheme = usePreferences((s) => s.setTheme);
  const next = resolved === 'dark' ? 'light' : 'dark';
  return (
    <IconButton
      icon={resolved === 'dark' ? Sun : Moon}
      label={t(`settings.${next}`)}
      tooltipSide={tooltipSide}
      variant="ghost"
      onClick={() => setTheme(next)}
    />
  );
}
