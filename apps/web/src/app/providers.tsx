import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DMeetProvider } from '@dmeet/react';
import { initI18n } from '@dmeet/i18n';
import { ApiProvider, NotifierProvider, usePreferences } from '@dmeet/shared';
import { Toaster } from 'sonner';
import { appApi } from '@/lib/api';
import { dmeet } from '@/lib/dmeet-client';
import { sonnerNotifier } from '@/lib/notifier';
import { useApplyLanguage, useDirection } from '@/hooks/use-language';
import { useApplyTheme, useResolvedTheme } from '@/hooks/use-theme';

// Shared translations (@dmeet/i18n), started in the saved language.
initI18n(usePreferences.getState().language);

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

/** Keeps <html> in step with theme and language preferences, and hosts the toaster. */
function AppChrome({ children }: { children: ReactNode }) {
  useApplyTheme();
  useApplyLanguage();
  const theme = useResolvedTheme();
  const dir = useDirection();
  return (
    <>
      {children}
      <Toaster
        theme={theme}
        dir={dir}
        position="top-center"
        closeButton
        toastOptions={{
          classNames: {
            toast: 'font-sans !rounded-2xl !border-border !bg-surface !text-fg !shadow-float',
            description: '!text-fg-muted',
            actionButton: '!rounded-lg !bg-primary !px-3 !font-semibold !text-primary-fg',
            closeButton: '!border-border !bg-surface !text-fg-muted',
            error: '!text-danger',
            success: '[&_[data-icon]]:!text-success',
            warning: '[&_[data-icon]]:!text-warning',
          },
        }}
      />
    </>
  );
}

/** Every app-wide provider, in one place. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider value={appApi}>
        <DMeetProvider client={dmeet}>
          <NotifierProvider notifier={sonnerNotifier}>
            <AppChrome>{children}</AppChrome>
          </NotifierProvider>
        </DMeetProvider>
      </ApiProvider>
    </QueryClientProvider>
  );
}
