import { createFileRoute } from '@tanstack/react-router';
import { RequirePage } from '@/features/portal/PortalLayout';
import { AuditPage } from '@/features/portal/admin/AuditPage';

export const Route = createFileRoute('/app/audit')({
  component: () => (
    <RequirePage page="audit">
      <AuditPage />
    </RequirePage>
  ),
});
