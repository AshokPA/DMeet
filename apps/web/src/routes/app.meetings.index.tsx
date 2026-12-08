import { createFileRoute } from '@tanstack/react-router';
import { RequirePage } from '@/features/portal/PortalLayout';
import { MeetingsPage } from '@/features/portal/meetings/MeetingsPage';

export const Route = createFileRoute('/app/meetings/')({
  component: () => (
    <RequirePage page="meetings">
      <MeetingsPage />
    </RequirePage>
  ),
});
