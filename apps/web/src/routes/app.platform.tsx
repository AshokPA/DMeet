import { createFileRoute } from '@tanstack/react-router';
import { RequirePage } from '@/features/portal/PortalLayout';
import { PlatformPage } from '@/features/portal/admin/PlatformPage';

export const Route = createFileRoute('/app/platform')({
  component: () => (
    <RequirePage page="platform">
      <PlatformPage />
    </RequirePage>
  ),
});
