/** Only same-site paths are followed after signing in. */
export function safeRedirect(value: unknown, fallback = '/app'): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : fallback;
}

/** Search params of the sign-in and sign-up pages. */
export function authSearch(search: Record<string, unknown>): { redirect?: string; invite?: string } {
  return {
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
    invite: typeof search.invite === 'string' ? search.invite : undefined,
  };
}
