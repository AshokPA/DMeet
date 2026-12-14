import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { initI18n } from '@dmeet/i18n';
import { usePreferences } from '@dmeet/shared';
import { AppProviders } from '@/app/providers';
import { router } from '@/app/router';
import '@/styles/index.css';
import '@/lib/effects-debug';

// Shared translations (@dmeet/i18n) in the saved language. Only English is in the main bundle,
// so another language is fetched first and the first screen is already in it.
void initI18n(usePreferences.getState().language).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    </StrictMode>,
  );
});
