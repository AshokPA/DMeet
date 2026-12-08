import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

const badge = cva('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition-colors [&_svg]:size-3.5', {
  variants: {
    tone: {
      neutral: 'bg-surface-muted text-fg-muted',
      primary: 'bg-primary-soft text-primary-soft-fg',
      danger: 'bg-danger-soft text-danger-soft-fg',
      warning: 'bg-warning/15 text-warning-soft-fg',
      success: 'bg-success/15 text-success-soft-fg',
      accent: 'bg-accent-soft text-accent-soft-fg',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>;

export function Badge({ tone, className, ...props }: BadgeProps) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}
