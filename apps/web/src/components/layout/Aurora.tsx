import { cn } from '@/lib/cn';

/** Slow drifting Lagoon and Coral glows behind a hero section. Purely decorative. */
export function Aurora({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0 -z-10 overflow-hidden', className)}>
      <div className="absolute -top-40 start-[-10%] size-[34rem] animate-drift rounded-full bg-primary/20 blur-3xl dark:bg-primary/15" />
      <div className="absolute -bottom-48 end-[-8%] size-[30rem] animate-drift-slow rounded-full bg-accent/15 blur-3xl dark:bg-accent/10" />
      <div className="absolute start-1/2 top-1/3 size-[22rem] animate-drift rounded-full bg-brand-to/10 blur-3xl [animation-delay:-6s]" />
    </div>
  );
}
