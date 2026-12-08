import i18next, { type i18n as I18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { defaultLanguage, defaultNamespace, resources, type Language } from './languages';

/**
 * Initializes the shared i18next instance for React (web, desktop and React Native alike).
 * Call once at app start, before rendering.
 */
export function initI18n(language: Language): I18n {
  if (!i18next.isInitialized) {
    void i18next.use(initReactI18next).init({
      resources,
      lng: language,
      fallbackLng: defaultLanguage,
      defaultNS: defaultNamespace,
      interpolation: { escapeValue: false }, // React escapes already
    });
  }
  return i18next;
}

export { i18next as i18n };
