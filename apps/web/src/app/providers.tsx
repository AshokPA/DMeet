import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { i18n } from '@dmeet/i18n';
import { ApiProvider, NotifierProvider, useSyncLanguage } from '@dmeet/shared';
import { Toaster } from 'sonner';
import { appApi } from '@/lib/api';
import { sonnerNotifier } from '@/lib/notifier';
import { useApplyLanguage, useDirection } from '@/hooks/use-language';
import { useApplyTheme, useResolvedTheme } from '@/hooks/use-theme';

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

/** Keeps <html> in step with theme and language preferences, and hosts the toaster. */
function AppChrome({ children }: { children: ReactNode }) {
  useApplyTheme();
  useApplyLanguage();
  useSyncLanguage();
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
            error: '!text-danger-text',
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
    // The i18next instance goes in by context too: the production bundle drops initReactI18next's
    // setI18n() call, and without this every text shows as its key (e.g. home.title).
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <ApiProvider value={appApi}>
          <NotifierProvider notifier={sonnerNotifier}>
            <AppChrome>{children}</AppChrome>
          </NotifierProvider>
        </ApiProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
