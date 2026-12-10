import { useCallback } from 'react';
import { useNotifier } from '../notify/notifier';
import { useErrorDetails } from './use-error-details';

/** Runs an SDK call; any error becomes a translated notification instead of an unhandled rejection. */
export function useRunAction() {
  const notifier = useNotifier();
  const errorDetails = useErrorDetails();
  return useCallback(
    async (action: () => Promise<unknown>) => {
      try {
        await action();
      } catch (err) {
        const { message, reference } = errorDetails(err);
        notifier.error(message, { reference });
      }
    },
    [notifier, errorDetails],
  );
}
