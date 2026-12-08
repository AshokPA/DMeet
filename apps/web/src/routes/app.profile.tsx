import { createFileRoute } from '@tanstack/react-router';
import { RequirePage } from '@/features/portal/PortalLayout';
import { ProfilePage } from '@/features/portal/admin/ProfilePage';

export const Route = createFileRoute('/app/profile')({
  component: () => (
    <RequirePage page="profile">
      <ProfilePage />
    </RequirePage>
  ),
});
