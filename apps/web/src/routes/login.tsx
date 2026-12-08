import { createFileRoute } from '@tanstack/react-router';
import { LoginPage } from '@/features/auth/LoginPage';
import { authSearch } from '@/lib/redirect';

export const Route = createFileRoute('/login')({
  validateSearch: authSearch,
  component: function LoginRoute() {
    const search = Route.useSearch();
    return <LoginPage {...search} />;
  },
});
