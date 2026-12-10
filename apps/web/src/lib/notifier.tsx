import { toast, type ExternalToast } from 'sonner';
import type { Notifier, NotifyOptions } from '@dmeet/shared';
import { ErrorReference } from '@/components/ui/ErrorReference';

const options = (o?: NotifyOptions): ExternalToast => ({
  id: o?.id,
  duration: o?.duration,
  action: o?.action,
  // Errors carry "Error … · Ref …" under the message, with a copy button for support.
  description: o?.reference ? <ErrorReference reference={o.reference} /> : undefined,
});

/** Shared notifications (@dmeet/shared) shown as sonner toasts on web and desktop. */
export const sonnerNotifier: Notifier = {
  info: (message, o) => void toast(message, options(o)),
  success: (message, o) => void toast.success(message, options(o)),
  warning: (message, o) => void toast.warning(message, options(o)),
  error: (message, o) => void toast.error(message, options(o)),
  dismiss: (id) => void toast.dismiss(id),
};
