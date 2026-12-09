import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { detectLanguage, type Language } from '@dmeet/i18n';
import type { LayoutChoice } from '../lib/stage-layout';
import { persistStorage, rehydrators } from './storage';

export type ThemePreference = 'light' | 'dark' | 'system';
export type DeviceKind = 'microphoneId' | 'cameraId' | 'speakerId';

export interface PreferencesState {
  theme: ThemePreference;
  language: Language;
  displayName: string;
  /** Join with these on (pre-join toggles). */
  micEnabled: boolean;
  cameraEnabled: boolean;
  /** Chosen devices ('' = system default). */
  microphoneId: string;
  cameraId: string;
  speakerId: string;
  /** Call layout: gallery (default), speaker, or auto (speaker view once gallery tiles get small). */
  layout: LayoutChoice;
  setTheme: (theme: ThemePreference) => void;
  setLanguage: (language: Language) => void;
  setDisplayName: (name: string) => void;
  setMicEnabled: (on: boolean) => void;
  setCameraEnabled: (on: boolean) => void;
  setDevice: (kind: DeviceKind, id: string) => void;
  setLayout: (layout: LayoutChoice) => void;
}

/** User preferences, persisted as "dmeet.preferences" on every platform. */
export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: 'system',
      language: detectLanguage(),
      displayName: '',
      micEnabled: true,
      cameraEnabled: true,
      microphoneId: '',
      cameraId: '',
      speakerId: '',
      layout: 'gallery',
      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language }),
      setDisplayName: (displayName) => set({ displayName }),
      setMicEnabled: (micEnabled) => set({ micEnabled }),
      setCameraEnabled: (cameraEnabled) => set({ cameraEnabled }),
      setDevice: (kind, id) => set({ [kind]: id }),
      setLayout: (layout) => set({ layout }),
    }),
    // Version stays 1: persist fills in fields that older saved data doesn't have (layout) from the defaults.
    { name: 'dmeet.preferences', version: 1, storage: createJSONStorage(() => persistStorage) },
  ),
);
rehydrators.push(() => usePreferences.persist.rehydrate());

/** 'system' resolved with the OS setting (web: matchMedia, React Native: useColorScheme). */
export function resolveTheme(theme: ThemePreference, systemIsDark: boolean): 'light' | 'dark' {
  return theme === 'system' ? (systemIsDark ? 'dark' : 'light') : theme;
}
