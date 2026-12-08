import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessageKey } from '@dmeet/i18n';

/** Turns anything thrown (DMeetError or not) into a translated message. */
export function useErrorMessage(): (err: unknown) => string {
  const { t } = useTranslation();
  return useCallback((err: unknown) => t(errorMessageKey(err)), [t]);
}
