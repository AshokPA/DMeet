import { lazy, Suspense, useState } from 'react';
import { useMeetingAccess } from '@dmeet/shared';
import { Spinner } from '@/components/ui';
import { MeetingUnavailable } from './components/status/MeetingUnavailable';
import { StatusLayout } from './components/status/StatusLayout';

// The SDK comes with the meeting page: a bad link never downloads it.
const MeetingPage = lazy(() => import('./MeetingPage').then((m) => ({ default: m.MeetingPage })));

const Loading = () => (
  <StatusLayout>
    <Spinner className="size-8" />
  </StatusLayout>
);

/**
 * Checks a meeting code with the API before anything else: only meetings made in DMeet can be joined.
 * Unknown, ended, cancelled and unreachable get their own page; a joinable one loads the meeting.
 */
export function MeetingGate({ meetingId, debug }: { meetingId: string; debug: boolean }) {
  const access = useMeetingAccess(meetingId);
  const { status, preview } = access;
  const joinable = status === 'ready' && !!preview && preview.status !== 'ended' && preview.status !== 'cancelled';
  // Once the meeting page is up it stays, even if a later check (after signing in) answers differently.
  const [entered, setEntered] = useState(false);
  if (joinable && !entered) setEntered(true);

  if (entered || joinable)
    return (
      <Suspense fallback={<Loading />}>
        <MeetingPage meetingId={meetingId} debug={debug} access={access} />
      </Suspense>
    );
  if (status === 'not-found') return <MeetingUnavailable reason="not-found" />;
  if (status === 'unreachable') return <MeetingUnavailable reason="unreachable" onRetry={access.retry} error={access.error} />;
  if (preview?.status === 'ended') return <MeetingUnavailable reason="ended" />;
  if (preview?.status === 'cancelled') return <MeetingUnavailable reason="cancelled" />;
  return <Loading />;
}
