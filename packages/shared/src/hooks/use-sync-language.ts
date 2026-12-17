import { useEffect } from 'react';
import { useApi, useAuth } from '../auth/auth';
import { usePreferences } from '../stores/preferences';

/**
 * Saves the app's language to the account when they differ, so emails are written in the language of
 * the app used last. Mount once per app. If it fails, the next sign-in or language change tries again.
 */
export function useSyncLanguage(): void {
  const { api } = useApi();
  const language = usePreferences((s) => s.language);
  const saved = useAuth((s) => s.me?.user.locale);
  useEffect(() => {
    if (saved === undefined || saved === language) return;
    api.updateMe({ locale: language }).then(
      (me) => useAuth.setState((s) => (s.me?.user.id === me.user.id ? { me } : s)),
      () => undefined,
    );
  }, [api, saved, language]);
}
