import { useCallback } from 'react';
import { describeError } from '@dmeet/i18n';
import type { ErrorReference } from '../notify/notifier';
import { useErrorMessage } from './use-error-message';

export interface ErrorDetails {
  /** The translated text for the user. */
  message: string;
  /** What support needs: the error id and, for server errors, the ref. Undefined when the error has neither. */
  reference?: ErrorReference;
}

/** The text and the support reference of anything thrown, for error surfaces that show both. */
export function errorReference(err: unknown): ErrorReference | undefined {
  const { errorId, ref } = describeError(err);
  return errorId === undefined && ref === undefined ? undefined : { errorId, ref };
}

/** Turns anything thrown into a translated message plus its "Error … · Ref …" reference. */
export function useErrorDetails(): (err: unknown) => ErrorDetails {
  const errorMessage = useErrorMessage();
  return useCallback((err: unknown) => ({ message: errorMessage(err), reference: errorReference(err) }), [errorMessage]);
}
