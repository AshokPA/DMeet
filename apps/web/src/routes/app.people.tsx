import { createFileRoute } from '@tanstack/react-router';
import { RequirePage } from '@/features/portal/PortalLayout';
import { PeoplePage } from '@/features/portal/admin/PeoplePage';

export const Route = createFileRoute('/app/people')({
  component: () => (
    <RequirePage page="people">
      <PeoplePage />
    </RequirePage>
  ),
});
