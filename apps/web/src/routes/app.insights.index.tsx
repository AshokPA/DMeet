import { createFileRoute } from '@tanstack/react-router';
import { RequirePage } from '@/features/portal/PortalLayout';
import { SessionsPage } from '@/features/portal/insights/SessionsPage';

export const Route = createFileRoute('/app/insights/')({
  component: () => (
    <RequirePage page="insights">
      <SessionsPage />
    </RequirePage>
  ),
});
