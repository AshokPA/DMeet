import type { ReactNode } from 'react';
import { AppHeader } from '@/components/layout/AppHeader';

/** Centered single-message page (waiting, ended). */
export function StatusLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="flex max-w-md animate-pop-in flex-col items-center gap-6 text-center">{children}</div>
      </main>
    </div>
  );
}
