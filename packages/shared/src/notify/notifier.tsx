import { createContext, useContext, type ReactNode } from 'react';

/** The support reference of an error: shown as "Error 20107 · Ref 7KQ2M9XD4P" with a copy button on the web, as plain text elsewhere. */
export interface ErrorReference {
  errorId?: number;
  ref?: string;
}

export interface NotifyOptions {
  /** Same id = replace the existing notification instead of stacking. */
  id?: string;
  /** Milliseconds; Infinity keeps it until dismissed. */
  duration?: number;
  action?: { label: string; onClick: () => void };
  /** For errors: the id and ref to show under the message. */
  reference?: ErrorReference;
}

/**
 * How shared logic shows notifications. Each platform plugs in its own UI:
 * web/desktop → sonner toasts, React Native → a toast library or Alert.
 */
export interface Notifier {
  info(message: string, options?: NotifyOptions): void;
  success(message: string, options?: NotifyOptions): void;
  warning(message: string, options?: NotifyOptions): void;
  error(message: string, options?: NotifyOptions): void;
  /** Dismiss one notification by id, or all of them. */
  dismiss(id?: string): void;
}

const silent: Notifier = { info() {}, success() {}, warning() {}, error() {}, dismiss() {} };

const NotifierContext = createContext<Notifier>(silent);

export function NotifierProvider({ notifier, children }: { notifier: Notifier; children: ReactNode }) {
  return <NotifierContext.Provider value={notifier}>{children}</NotifierContext.Provider>;
}

export function useNotifier(): Notifier {
  return useContext(NotifierContext);
}
