import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

const avatar = cva('inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white', {
  variants: {
    size: {
      sm: 'size-8 text-xs',
      md: 'size-10 text-sm',
      lg: 'size-16 text-xl',
      xl: 'size-24 text-3xl',
    },
  },
  defaultVariants: { size: 'md' },
});

/** Background colors picked from the name so each person keeps theirs. Each is at least 4.5:1 against the white initials (WCAG AA). */
const PALETTE = ['#0b7a66', '#c4502a', '#7c5cd6', '#c2417a', '#2a7d44', '#9a6312', '#2a6f9e', '#9a4fb0'];

function colorFor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)!) | 0;
  return PALETTE[Math.abs(hash) % PALETTE.length]!;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '?';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

export type AvatarProps = VariantProps<typeof avatar> & { name: string; className?: string };

export function Avatar({ name, size, className }: AvatarProps) {
  return (
    <span aria-hidden className={cn(avatar({ size }), className)} style={{ backgroundColor: colorFor(name) }}>
      {initials(name)}
    </span>
  );
}
