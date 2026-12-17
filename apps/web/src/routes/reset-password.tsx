import { createFileRoute, useLocation } from '@tanstack/react-router';
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage';

export const Route = createFileRoute('/reset-password')({
  component: function ResetPasswordRoute() {
    // After the #, so the browser never sends it to a server.
    const token = useLocation({ select: (l) => new URLSearchParams(l.hash).get('token') ?? '' });
    return <ResetPasswordPage key={token} token={token} />;
  },
});
