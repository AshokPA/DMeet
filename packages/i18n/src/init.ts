import i18next, { type i18n as I18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { defaultLanguage, defaultNamespace, resources, translationLoaders, type Language } from './languages';

/** Fetches a language's translations if they aren't loaded yet. Safe to call more than once. */
export async function loadLanguage(language: Language): Promise<void> {
  if (i18next.hasResourceBundle(language, defaultNamespace)) return;
  i18next.addResourceBundle(language, defaultNamespace, await translationLoaders[language]());
}

/** Loads a language, then switches to it. Use this instead of i18n.changeLanguage(). */
export async function setLanguage(language: Language): Promise<void> {
  await loadLanguage(language);
  if (i18next.language !== language) await i18next.changeLanguage(language);
}

/**
 * Initializes the shared i18next instance for React (web, desktop and React Native alike).
 * Call once at app start and render when it resolves: for a language other than English it
 * loads that language first, so the first screen isn't English.
 */
export async function initI18n(language: Language): Promise<I18n> {
  if (!i18next.isInitialized) {
    await i18next.use(initReactI18next).init({
      resources,
      lng: defaultLanguage,
      fallbackLng: defaultLanguage,
      defaultNS: defaultNamespace,
      interpolation: { escapeValue: false }, // React escapes already
    });
  }
  // A language that fails to load (offline) falls back to English rather than blocking the app.
  await setLanguage(language).catch(() => undefined);
  return i18next;
}

export { i18next as i18n };
