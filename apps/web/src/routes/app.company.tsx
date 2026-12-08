import { createFileRoute } from '@tanstack/react-router';
import { RequirePage } from '@/features/portal/PortalLayout';
import { CompanyPage } from '@/features/portal/admin/CompanyPage';

export const Route = createFileRoute('/app/company')({
  component: () => (
    <RequirePage page="company">
      <CompanyPage />
    </RequirePage>
  ),
});
