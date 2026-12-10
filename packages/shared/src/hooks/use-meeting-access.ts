import { useCallback, useEffect, useState } from 'react';
import type { MeetingPreviewDto, MeetingSettings } from '@dmeet/contracts';
import { useApi, useAuth } from '../auth/auth';

export interface JoinAccess {
  /** Join ticket for `JoinOptions.token`. */
  token: string;
  /** The name others will see (signed-in people always use their account name). */
  displayName: string;
  /** The meeting's options, e.g. muteOnEntry / videoOffOnEntry for the pre-join defaults. */
  settings: MeetingSettings;
}

/**
 * - `loading`: still asking the API;
 * - `ready`: a meeting DMeet made (it may be ended or cancelled: see `preview.status`);
 * - `not-found`: DMeet never made this code, or its link was replaced;
 * - `unreachable`: the API couldn't be asked (offer a retry).
 */
export type AccessStatus = 'loading' | 'ready' | 'not-found' | 'unreachable';

/** What the preview request gave: undefined while it runs, the preview (null for "no such meeting"), or the error. */
export type PreviewResult = undefined | { preview: MeetingPreviewDto | null } | { error: unknown };

/** The page to show for a preview answer. */
export function accessStatus(result: PreviewResult): AccessStatus {
  if (!result) return 'loading';
  if ('error' in result) return 'unreachable';
  return result.preview ? 'ready' : 'not-found';
}

/**
 * What it takes to join a meeting code. Only meetings made in DMeet (the portal or the API) exist:
 * the preview says which one it is, and every join gets a join ticket from the API first.
 */
export function useMeetingAccess(code: string) {
  const { api } = useApi();
  const auth = useAuth((s) => s.status);
  const [result, setResult] = useState<PreviewResult>(undefined);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (auth === 'loading') return;
    // The previous answer stays until the new one arrives, so a meeting in progress is never unmounted.
    let current = true;
    api
      .meetingPreview(code)
      .then((preview) => current && setResult({ preview }))
      .catch((error: unknown) => current && setResult({ error }));
    return () => {
      current = false;
    };
  }, [api, code, auth, attempt]);

  const preview = result && 'preview' in result ? result.preview : null;
  /** Why the API couldn't be asked (status `unreachable`), for the error reference. */
  const error = result && 'error' in result ? result.error : undefined;
  const prepare = useCallback(
    async ({ displayName, passcode }: { displayName: string; passcode?: string }): Promise<JoinAccess> => {
      const r = await api.joinTicket(code, { displayName, passcode: passcode?.trim() || undefined });
      return { token: r.ticket, displayName: r.displayName, settings: r.settings };
    },
    [api, code],
  );
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const status = auth === 'loading' ? 'loading' : accessStatus(result);

  return { status, loading: status === 'loading', preview, error, signedIn: auth === 'signed-in', prepare, retry };
}

export type MeetingAccess = ReturnType<typeof useMeetingAccess>;
