import { createFileRoute } from '@tanstack/react-router';
import { RequirePage } from '@/features/portal/PortalLayout';
import { RolesPage } from '@/features/portal/admin/RolesPage';

export const Route = createFileRoute('/app/roles')({
  component: () => (
    <RequirePage page="roles">
      <RolesPage />
    </RequirePage>
  ),
});
