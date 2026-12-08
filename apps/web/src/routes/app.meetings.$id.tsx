import { createFileRoute } from '@tanstack/react-router';
import { RequirePage } from '@/features/portal/PortalLayout';
import { MeetingDetailPage } from '@/features/portal/meetings/MeetingDetailPage';

export const Route = createFileRoute('/app/meetings/$id')({
  component: function MeetingDetailRoute() {
    const { id } = Route.useParams();
    return (
      <RequirePage page="meetings">
        <MeetingDetailPage key={id} id={id} />
      </RequirePage>
    );
  },
});
