import { createApi } from '@dmeet/shared';
import { env } from '@/config/env';

/** The one DMeet API client for the app (provided via <ApiProvider>). */
export const appApi = createApi({ baseUrl: env.apiUrl });

// Sign in again from the refresh cookie, if there is a session.
void appApi.restoreSession();
