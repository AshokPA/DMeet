import { useCallback, useEffect, useState } from 'react';
import type { MeetingPreviewDto, MeetingSettings } from '@dmeet/contracts';
import { useApi, useAuth } from '../auth/auth';

export interface JoinAccess {
  /** Join ticket for `JoinOptions.token`; absent for open meetings. */
  token?: string;
  /** The name others will see (signed-in people always use their account name). */
  displayName: string;
  /** Company meeting options, e.g. muteOnEntry / videoOffOnEntry for the pre-join defaults. */
  settings?: MeetingSettings;
}

/**
 * What it takes to join a meeting code. Company meetings (made in the portal) have a preview
 * and need a join ticket from the API; any other code is an open meeting, joined as before.
 * If the API can't be reached the meeting is treated as open: the DMeet server still enforces
 * the company's rules and answers `ticket-required` when a ticket is needed.
 */
export function useMeetingAccess(code: string) {
  const { api } = useApi();
  const status = useAuth((s) => s.status);
  // undefined: still loading; null: an open meeting.
  const [preview, setPreview] = useState<MeetingPreviewDto | null | undefined>(undefined);

  useEffect(() => {
    if (status === 'loading') return;
    let current = true;
    api
      .meetingPreview(code)
      .then((p) => current && setPreview(p))
      .catch(() => current && setPreview(null));
    return () => {
      current = false;
    };
  }, [api, code, status]);

  const prepare = useCallback(
    async ({ displayName, passcode }: { displayName: string; passcode?: string }): Promise<JoinAccess> => {
      if (!preview) return { displayName };
      const r = await api.joinTicket(code, { displayName, passcode: passcode?.trim() || undefined });
      return { token: r.ticket, displayName: r.displayName, settings: r.settings };
    },
    [api, code, preview],
  );

  return { loading: status === 'loading' || preview === undefined, preview: preview ?? null, signedIn: status === 'signed-in', prepare };
}

export type MeetingAccess = ReturnType<typeof useMeetingAccess>;
