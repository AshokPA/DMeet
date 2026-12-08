import { useCallback } from 'react';
import { useNotifier } from '../notify/notifier';
import { useErrorMessage } from './use-error-message';

/** Runs an SDK call; any error becomes a translated notification instead of an unhandled rejection. */
export function useRunAction() {
  const notifier = useNotifier();
  const errorMessage = useErrorMessage();
  return useCallback(
    async (action: () => Promise<unknown>) => {
      try {
        await action();
      } catch (err) {
        notifier.error(errorMessage(err));
      }
    },
    [notifier, errorMessage],
  );
}
