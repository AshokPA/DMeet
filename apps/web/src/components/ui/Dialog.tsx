import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { IconButton } from './IconButton';
import { Typography } from './Typography';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  /** Buttons row at the bottom. */
  footer?: ReactNode;
  className?: string;
  'data-testid'?: string;
}

/** A modal dialog built on the native <dialog> element (focus trap, Escape and top layer for free). */
export function Dialog({ open, onClose, title, description, children, footer, className, 'data-testid': testId }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useTranslation();
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    // The backdrop click (below) has a keyboard twin: Escape, handled by onCancel.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // A click on the backdrop lands on the <dialog> element itself. Keyboard users close with Escape (onCancel).
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby={titleId}
      data-testid={testId}
      className={cn('m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-border bg-surface p-0 text-fg shadow-float open:animate-pop-in', className)}
    >
      {open && (
        <div className="flex flex-col gap-5 p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <Typography id={titleId} variant="h4">
                {title}
              </Typography>
              {description && <Typography variant="description">{description}</Typography>}
            </div>
            <IconButton icon={X} label={t('common.close')} tooltip={false} size="sm" variant="ghost" onClick={onClose} className="-me-2 -mt-1" />
          </div>
          {children}
          {footer && <div className="flex flex-wrap justify-end gap-2">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
