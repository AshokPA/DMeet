import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { describeError } from '@dmeet/i18n';

/** Turns anything thrown (DMeetError, ApiError or not) into a translated message: id → category → code → generic. */
export function useErrorMessage(): (err: unknown) => string {
  const { t } = useTranslation();
  return useCallback(
    (err: unknown) => {
      const { keys, params } = describeError(err);
      return t(keys, params);
    },
    [t],
  );
}
