import { cn } from '@/lib/cn';

/** Three bouncing bars: "this person is speaking". */
export function AudioBars({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn('inline-flex h-3 items-end gap-[2px]', className)}>
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="w-[3px] animate-pulse rounded-full bg-current"
          style={{ height: delay === 150 ? '100%' : '60%', animationDelay: `${delay}ms`, animationDuration: '700ms' }}
        />
      ))}
    </span>
  );
}
