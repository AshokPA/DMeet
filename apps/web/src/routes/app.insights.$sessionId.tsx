import { createFileRoute } from '@tanstack/react-router';
import { RequirePage } from '@/features/portal/PortalLayout';
import { SessionDetailPage } from '@/features/portal/insights/SessionDetailPage';

export const Route = createFileRoute('/app/insights/$sessionId')({
  component: function SessionDetailRoute() {
    const { sessionId } = Route.useParams();
    return (
      <RequirePage page="insights">
        <SessionDetailPage key={sessionId} sessionId={sessionId} />
      </RequirePage>
    );
  },
});
