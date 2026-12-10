import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { create } from 'zustand';
import { ApiClient, type ApiClientOptions } from '@dmeet/api-client';
import { can, type AuthResponse, type MeResponse, type Permission } from '@dmeet/contracts';

export type AuthStatus = 'loading' | 'signed-out' | 'signed-in';

export interface AuthState {
  status: AuthStatus;
  me: MeResponse | null;
}

/** Who is signed in. Filled by the ApiClient that createApi() makes. */
export const useAuth = create<AuthState>()(() => ({ status: 'loading', me: null }));

/**
 * The one API client for an app, wired to the auth store. Call `restoreSession()` at startup:
 * it signs in again from the refresh cookie (web, Electron) if there is a session.
 */
export function createApi(options: Omit<ApiClientOptions, 'onAuth' | 'onSignedOut'>) {
  const api = new ApiClient({
    ...options,
    onAuth: (r: AuthResponse) => useAuth.setState({ status: 'signed-in', me: r.me }),
    onSignedOut: () => useAuth.setState({ status: 'signed-out', me: null }),
  });
  const restoreSession = async () => {
    try {
      const r = await api.refresh();
      if (!r) useAuth.setState({ status: 'signed-out', me: null });
    } catch {
      // API unreachable: meetings still work without an account.
      useAuth.setState({ status: 'signed-out', me: null });
    }
  };
  /** After a change to the profile or company, reload who I am. */
  const reloadMe = async () => useAuth.setState({ me: await api.me() });
  const logout = async () => {
    await api.logout().catch(() => undefined);
    useAuth.setState({ status: 'signed-out', me: null });
  };
  return { api, restoreSession, reloadMe, logout };
}

export type AppApi = ReturnType<typeof createApi>;

const ApiContext = createContext<AppApi | null>(null);

export function ApiProvider({ value, children }: { value: AppApi; children: ReactNode }) {
  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>;
}

/** The app's API client and session actions. */
export function useApi(): AppApi {
  const value = useContext(ApiContext);
  if (!value) throw new Error('useApi() needs an <ApiProvider>.');
  return value;
}

/** Whether the signed-in user has a permission in the active company. UI only: the API checks again. */
export function useCan(): (permission: Permission) => boolean {
  const permissions = useAuth((s) => s.me?.permissions);
  return useCallback((permission: Permission) => !!permissions && can(permissions, permission), [permissions]);
}

/** Whether the signed-in user holds the active company's Super admin seat (or it is their personal workspace). */
export function useIsOwner(): boolean {
  return useAuth((s) => !!s.me?.isOwner);
}
