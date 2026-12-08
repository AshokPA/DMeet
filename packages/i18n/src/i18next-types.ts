import type en from './locales/en.json';

// Typed translation keys in every app: t('home.title') is checked against en.json.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof en };
  }
}

export {};
