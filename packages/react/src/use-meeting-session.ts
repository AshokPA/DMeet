import { useCallback, useEffect, useState } from 'react';
import { useDMeet } from './context.js';
import type { JoinOptions, Meeting } from '@dmeet/core';

const ACTIVE = new Set(['connecting', 'waiting', 'joined', 'reconnecting']);

/**
 * Owns the Meeting object for one meeting id. A Meeting can be joined once,
 * so joining again (after a failed join or after it ended) starts a new one.
 */
export function useMeetingSession(meetingId: string, { debug = false }: { debug?: boolean } = {}) {
  const dmeet = useDMeet();
  const [meeting, setMeeting] = useState<Meeting>(() => dmeet.meeting(meetingId));
  const [joinError, setJoinError] = useState<unknown>(null);

  const join = useCallback(
    async (options: JoinOptions) => {
      let target = meeting;
      if (target.state !== 'idle') {
        target = dmeet.meeting(meetingId);
        setMeeting(target);
      }
      setJoinError(null);
      try {
        await target.join(options);
      } catch (err) {
        // 'denied' is shown by the ended screen, everything else back on the pre-join screen.
        if ((err as { code?: string }).code !== 'denied') setJoinError(err);
      }
    },
    [dmeet, meeting, meetingId],
  );

  /** Back to the pre-join screen with a fresh meeting (Rejoin). */
  const reset = useCallback(() => {
    setJoinError(null);
    setMeeting(dmeet.meeting(meetingId));
  }, [dmeet, meetingId]);

  // Debug: expose the meeting as globalThis.meeting (browser console, e2e tests).
  useEffect(() => {
    if (debug) (globalThis as { meeting?: Meeting }).meeting = meeting;
  }, [debug, meeting]);

  // Leaving the page leaves the meeting.
  useEffect(
    () => () => {
      if (ACTIVE.has(meeting.state)) void meeting.leave();
    },
    [meeting],
  );

  return { meeting, join, joinError, reset };
}

export type MeetingSession = ReturnType<typeof useMeetingSession>;
