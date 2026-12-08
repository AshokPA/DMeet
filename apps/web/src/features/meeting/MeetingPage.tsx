import { DMeetProvider, MeetingProvider, useMeetingSession, useMeetingStore, type MeetingSession } from '@dmeet/react';
import { useMeetingAccess, type MeetingAccess } from '@dmeet/shared';
import { dmeet } from '@/lib/dmeet-client';
import { PreJoinScreen } from './components/prejoin/PreJoinScreen';
import { MeetingRoom } from './components/room/MeetingRoom';
import { EndedScreen } from './components/status/EndedScreen';
import { WaitingScreen } from './components/status/WaitingScreen';

/** One meeting, from the pre-join screen to the end. */
/** The SDK is provided here, not app-wide: only the meeting route (and the settings dialog) load it. */
export function MeetingPage(props: { meetingId: string; debug: boolean }) {
  return (
    <DMeetProvider client={dmeet}>
      <MeetingSession {...props} />
    </DMeetProvider>
  );
}

function MeetingSession({ meetingId, debug }: { meetingId: string; debug: boolean }) {
  const session = useMeetingSession(meetingId, { debug });
  const access = useMeetingAccess(meetingId);
  return (
    <MeetingProvider meeting={session.meeting}>
      <MeetingScreens session={session} access={access} />
    </MeetingProvider>
  );
}

function MeetingScreens({ session, access }: { session: MeetingSession; access: MeetingAccess }) {
  const state = useMeetingStore((s) => s.state);
  const endReason = useMeetingStore((s) => s.endReason);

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
