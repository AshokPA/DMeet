import { useEffect } from 'react';
import { directionOf, setLanguage } from '@dmeet/i18n';
import { usePreferences } from '@dmeet/shared';

/** Keeps i18next, <html lang> and <html dir> in step with the language preference. Mount once. */
export function useApplyLanguage(): void {
  const language = usePreferences((s) => s.language);
  useEffect(() => {
    // Fetch the language first (only English is bundled), then switch text and direction together.
    let current = true;
    // If it can't be fetched (offline), the page stays as it was rather than turning RTL in English.
    setLanguage(language).then(
      () => {
        if (!current) return;
        document.documentElement.lang = language;
        document.documentElement.dir = directionOf(language);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [language]);
}

/** 'ltr' | 'rtl' for the current language. */
export function useDirection() {
  return directionOf(usePreferences((s) => s.language));
}
