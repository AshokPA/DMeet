import { createFileRoute } from '@tanstack/react-router';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { authSearch } from '@/lib/redirect';

export const Route = createFileRoute('/register')({
  validateSearch: authSearch,
  component: function RegisterRoute() {
    const search = Route.useSearch();
    return <RegisterPage {...search} />;
  },
});
