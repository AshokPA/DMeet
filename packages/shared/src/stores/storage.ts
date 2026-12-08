import type { StateStorage } from 'zustand/middleware';

const memory = new Map<string, string>();
const memoryStorage: StateStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, v),
  removeItem: (k) => void memory.delete(k),
};

let adapter: StateStorage = typeof localStorage !== 'undefined' ? localStorage : memoryStorage;

/**
 * Where persisted stores save. Browsers and Electron default to localStorage;
 * React Native calls setPersistStorage(AsyncStorage) at startup.
 */
export function setPersistStorage(storage: StateStorage): void {
  adapter = storage;
  for (const rehydrate of rehydrators) void rehydrate();
}

/** @internal Registered by each persisted store so it reloads after setPersistStorage(). */
export const rehydrators: Array<() => Promise<void> | void> = [];

/** A StateStorage that always forwards to the current adapter. */
export const persistStorage: StateStorage = {
  getItem: (name) => adapter.getItem(name),
  setItem: (name, value) => adapter.setItem(name, value),
  removeItem: (name) => adapter.removeItem(name),
};
