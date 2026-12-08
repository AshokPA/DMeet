import { useId } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';

/**
 * The DMeet mark: a "D" drawn as a speech bubble (chat and meetings in one shape) with a
 * coral "live" dot inside, on a Lagoon tile. `live` makes the dot breathe.
 * Keep in step with public/favicon.svg.
 */
export function LogoMark({ className, live = true }: { className?: string; live?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn('size-8 shrink-0', className)}>
      <defs>
        <linearGradient id={`${id}-tile`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--brand-from)" />
          <stop offset="1" stopColor="var(--brand-to)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="10" fill={`url(#${id}-tile)`} />
      {/* Soft highlight on the top edge */}
      <rect x="1" y="1" width="30" height="15" rx="9" fill="white" opacity="0.08" />
      {/* The D: stem, bowl, and a bubble tail at the bottom left */}
      <path d="M9.5 8h6a8 8 0 0 1 0 16h-3.3l-4.6 3.4 1.4-4.6z" fill="white" />
      <circle cx="15.6" cy="16" r="2.9" fill="var(--accent)" className={cn('origin-[15.6px_16px]', live && 'animate-live')} />
    </svg>
  );
}

/** Logo mark + wordmark, linking home. */
export function Logo({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <Link to="/" className={cn('group inline-flex items-center gap-2.5 rounded-lg', className)}>
      <LogoMark className="transition-transform duration-300 ease-out group-hover:-rotate-6 group-hover:scale-105" />
      <span className="text-lg font-semibold tracking-tight text-fg" dir="ltr">
        {t('app.name')}
      </span>
    </Link>
  );
}
