/**
 * Shared localization for every DMeet app (web, desktop, React Native).
 *
 * - Translations: locales/<code>.json (en.json is the source of truth for keys).
 * - Add a language: create locales/<code>.json with the same keys and add it to
 *   `languages` and `translationLoaders` in languages.ts. `npm run typecheck -w @dmeet/i18n`
 *   fails if any key is missing.
 */
import './i18next-types';

export {
  languages,
  defaultLanguage,
  defaultNamespace,
  resources,
  translationLoaders,
  isLanguage,
  directionOf,
  detectLanguage,
  type Direction,
  type Language,
  type TranslationSchema,
} from './languages';
export { describeError, errorMessageKey, type ErrorDescription, type ErrorMessageKey } from './errors';
export { initI18n, loadLanguage, setLanguage, i18n } from './init';
