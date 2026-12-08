import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { directionOf } from '@dmeet/i18n';
import { usePreferences } from '@dmeet/shared';

/** Keeps i18next, <html lang> and <html dir> in step with the language preference. Mount once. */
export function useApplyLanguage(): void {
  const language = usePreferences((s) => s.language);
  const { i18n } = useTranslation();
  useEffect(() => {
    void i18n.changeLanguage(language);
    document.documentElement.lang = language;
    document.documentElement.dir = directionOf(language);
  }, [language, i18n]);
}

/** 'ltr' | 'rtl' for the current language. */
export function useDirection() {
  return directionOf(usePreferences((s) => s.language));
}
