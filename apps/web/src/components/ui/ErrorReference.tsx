import { Check, Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ErrorReference as Reference } from '@dmeet/shared';
import { useCopy } from '@/hooks/use-copy';
import { cn } from '@/lib/cn';
import { IconButton } from './IconButton';
import { Typography } from './Typography';

/**
 * The quiet "Error 20107 · Ref 7KQ2M9XD4P" line under an error message, with a copy button for support.
 * Device errors have no ref and show only the id; with neither it renders nothing.
 *
 * <ErrorReference reference={{ errorId: 20107, ref: '7KQ2M9XD4P' }} onDanger />
 */
export function ErrorReference({ reference, onDanger = false, className }: { reference?: Reference; onDanger?: boolean; className?: string }) {
  const { t } = useTranslation();
  const { copy, copied } = useCopy(1500);
  if (!reference || (reference.errorId === undefined && reference.ref === undefined)) return null;
  const { errorId, ref } = reference;
  // Untranslated on purpose: support reads the copied line whatever the user's language. The time is when it was copied.
  const details = () => [errorId !== undefined && `Error ${errorId}`, ref && `Ref ${ref}`, new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')].filter(Boolean).join(' · ');

  return (
    <span className={cn('flex items-center gap-1', className)} data-testid="error-ref" data-error-id={errorId ?? undefined} data-ref={ref ?? undefined}>
      <Typography variant="caption" className={onDanger ? 'text-danger-soft-fg' : 'text-fg-subtle'}>
        {errorId !== undefined && (
          <>
            {t('errors.ref.error')}{' '}
            <bdi dir="ltr" className="font-mono tabular-nums">
              {errorId}
            </bdi>
          </>
        )}
        {errorId !== undefined && ref && ' · '}
        {ref && (
          <>
            {t('errors.ref.ref')}{' '}
            <bdi dir="ltr" className="font-mono">
              {ref}
            </bdi>
          </>
        )}
      </Typography>
      <IconButton
        icon={copied ? Check : Copy}
        label={t('errors.ref.copy')}
        size="sm"
        className={cn('size-7 w-7', copied && 'animate-enter text-primary', onDanger && !copied && 'text-danger-soft-fg')}
        onClick={() => void copy(details()).catch(() => undefined)}
        data-testid="error-ref-copy"
      />
      <span aria-live="polite" className="sr-only">
        {copied ? t('errors.ref.copied') : ''}
      </span>
    </span>
  );
}
