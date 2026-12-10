import { DMeetProvider, MeetingProvider, useMeetingSession, useMeetingStore, type MeetingSession } from '@dmeet/react';
import type { MeetingAccess } from '@dmeet/shared';
import { dmeet } from '@/lib/dmeet-client';
import { PreJoinScreen } from './components/prejoin/PreJoinScreen';
import { MeetingRoom } from './components/room/MeetingRoom';
import { EndedScreen } from './components/status/EndedScreen';
import { MeetingUnavailable } from './components/status/MeetingUnavailable';
import { WaitingScreen } from './components/status/WaitingScreen';

/**
 * One meeting, from the pre-join screen to the end, after MeetingGate checked the code. The SDK is
 * provided here, not app-wide: only the meeting route (and the settings dialog) load it.
 */
export function MeetingPage(props: { meetingId: string; debug: boolean; access: MeetingAccess }) {
  return (
    <DMeetProvider client={dmeet}>
      <MeetingSession {...props} />
    </DMeetProvider>
  );
}

function MeetingSession({ meetingId, debug, access }: { meetingId: string; debug: boolean; access: MeetingAccess }) {
  const session = useMeetingSession(meetingId, { debug });
  return (
    <MeetingProvider meeting={session.meeting}>
      <MeetingScreens session={session} access={access} />
    </MeetingProvider>
  );
}

function MeetingScreens({ session, access }: { session: MeetingSession; access: MeetingAccess }) {
  const state = useMeetingStore((s) => s.state);
  const endReason = useMeetingStore((s) => s.endReason);

  // The server is the last word: the link may have been replaced or closed since the page checked it.
  const joinCode = (session.joinError as { code?: string } | null)?.code;
  if (joinCode === 'meeting-not-found') return <MeetingUnavailable reason="not-found" />;
  if (joinCode === 'meeting-ended') return <MeetingUnavailable reason="ended" />;

  switch (state) {
    case 'waiting':
      return <WaitingScreen />;
    case 'joined':
    case 'reconnecting':
      return <MeetingRoom />;
    case 'ended':
      if (endReason !== 'join-failed' && !session.joinError) return <EndedScreen onRejoin={session.reset} />;
      break;
  }
  return <PreJoinScreen access={access} joining={state === 'connecting'} error={session.joinError} onJoin={(o) => void session.join(o)} />;
}
