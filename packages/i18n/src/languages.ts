import en from './locales/en.json';
import ar from './locales/ar.json';

export type Direction = 'ltr' | 'rtl';

export const languages = {
  en: { label: 'English', nativeLabel: 'English', dir: 'ltr' },
  ar: { label: 'Arabic', nativeLabel: 'العربية', dir: 'rtl' },
} as const satisfies Record<string, { label: string; nativeLabel: string; dir: Direction }>;

export type Language = keyof typeof languages;

export const defaultLanguage: Language = 'en';
export const defaultNamespace = 'translation';

/** i18next resources: { en: { translation: {...} }, ar: { translation: {...} } } */
export const resources = {
  en: { translation: en },
  ar: { translation: ar },
} as const;

/** The English file is the source of truth for keys (used for typed t()). */
export type TranslationSchema = typeof en;

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && value in languages;
}

export function directionOf(language: string): Direction {
  return isLanguage(language) ? languages[language].dir : 'ltr';
}

/** Best guess at the user's language, on any platform (Intl works in browsers, Electron and Hermes). */
export function detectLanguage(): Language {
  try {
    const code = Intl.DateTimeFormat().resolvedOptions().locale.split('-')[0];
    return isLanguage(code) ? code : defaultLanguage;
  } catch {
    return defaultLanguage;
  }
}
