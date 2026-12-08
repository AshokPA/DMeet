import { useEffect } from 'react';
import { resolveTheme, usePreferences } from '@dmeet/shared';
import { useMediaQuery } from './use-media-query';

/** The theme actually shown ('system' resolved through the OS setting). */
export function useResolvedTheme(): 'light' | 'dark' {
  const theme = usePreferences((s) => s.theme);
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  return resolveTheme(theme, prefersDark);
}

/** Keeps the `dark` class on <html> in step with the theme preference. Mount once. */
export function useApplyTheme(): void {
  const resolved = useResolvedTheme();
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark');
  }, [resolved]);
}
