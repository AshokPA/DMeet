import { Check, Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { languages, type Language } from '@dmeet/i18n';
import { IconButton, Menu, MenuItem, Popover } from '@/components/ui';
import { usePreferences } from '@dmeet/shared';

export function LanguageSwitcher({ side = 'bottom' }: { side?: 'top' | 'bottom' }) {
  const { t } = useTranslation();
  const language = usePreferences((s) => s.language);
  const setLanguage = usePreferences((s) => s.setLanguage);
  return (
    <Popover
      side={side}
      align="end"
      trigger={({ open, toggle }) => (
        <IconButton icon={Languages} label={t('settings.language')} tooltip={!open} tooltipSide={side} aria-expanded={open} onClick={toggle} />
      )}
    >
      {({ close }) => (
        <Menu label={t('settings.language')} className="min-w-44">
          {(Object.keys(languages) as Language[]).map((code) => (
            <MenuItem
              key={code}
              icon={code === language ? Check : undefined}
              label={languages[code].nativeLabel}
              onSelect={() => {
                setLanguage(code);
                close();
              }}
            />
          ))}
        </Menu>
      )}
    </Popover>
  );
}
