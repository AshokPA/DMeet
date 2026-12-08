import { createRouter } from '@tanstack/react-router';
import { ErrorPage } from '@/components/layout/ErrorPage';
import { routeTree } from '@/routeTree.gen';

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  scrollRestoration: true,
  // A page that crashes shows a translated DMeet page, not the router's built-in English error box.
  defaultErrorComponent: ErrorPage,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
