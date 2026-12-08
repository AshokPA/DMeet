import { createFileRoute, notFound } from '@tanstack/react-router';
import { MeetingPage } from '@/features/meeting/MeetingPage';
import { isValidMeetingCode } from '@dmeet/shared';

export const Route = createFileRoute('/$meetingId')({
  validateSearch: (search: Record<string, unknown>): { debug?: boolean } =>
    search.debug === true || search.debug === 'true' ? { debug: true } : {},
  beforeLoad: ({ params }) => {
    if (!isValidMeetingCode(params.meetingId)) throw notFound();
  },
  component: MeetingRoute,
});

function MeetingRoute() {
  const { meetingId } = Route.useParams();
  const { debug } = Route.useSearch();
  // key: a different meeting id starts a fresh session.
  return <MeetingPage key={meetingId} meetingId={meetingId} debug={!!debug} />;
}
