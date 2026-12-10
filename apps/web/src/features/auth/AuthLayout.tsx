import type { ReactNode } from 'react';
import { AppHeader } from '@/components/layout/AppHeader';
import { Aurora } from '@/components/layout/Aurora';
import { useErrorDetails } from '@dmeet/shared';
import { Card, ErrorReference, Typography } from '@/components/ui';

/** Centered card for sign-in, sign-up and invitation pages. */
export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="relative isolate flex min-h-full flex-col">
      <Aurora />
      <AppHeader />
      <main className="flex flex-1 items-start justify-center px-4 py-8 sm:items-center">
        <div className="w-full max-w-md animate-enter space-y-4">
          <Card className="space-y-6 bg-surface/90 p-6 shadow-float backdrop-blur sm:p-8">
            <div className="space-y-2">
              <Typography variant="h2">{title}</Typography>
              {subtitle && <Typography variant="description">{subtitle}</Typography>}
            </div>
            {children}
          </Card>
          {footer && <div className="text-center">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

export function FormError({ children, error }: { children?: ReactNode; error?: unknown }) {
  const errorDetails = useErrorDetails();
  const details = error === undefined ? undefined : errorDetails(error);
  return (
    <div role="alert" className="space-y-1 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger-soft-fg" data-testid="form-error">
      <div>{children ?? details?.message}</div>
      <ErrorReference reference={details?.reference} onDanger />
    </div>
  );
}
