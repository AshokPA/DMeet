import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, ErrorReference, Spinner, Typography } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useErrorDetails } from '@dmeet/shared';

/** Loading, error and empty states for a query-backed section. */
export function QueryState({
  isPending,
  error,
  onRetry,
  empty,
  emptyText,
  children,
}: {
  isPending: boolean;
  error: unknown;
  onRetry?: () => void;
  empty?: boolean;
  emptyText?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const errorDetails = useErrorDetails();
  if (isPending) {
    return (
      <div className="flex justify-center py-12">
        <Spinner className="size-6" label={t('common.loading')} />
      </div>
    );
  }
  if (error) {
    const details = errorDetails(error);
    return (
      <Card className="space-y-3 p-6 text-center shadow-none">
        <Typography variant="description">{details.message || t('portal.loadError')}</Typography>
        <ErrorReference reference={details.reference} className="justify-center" />
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t('portal.retry')}
          </Button>
        )}
      </Card>
    );
  }
  if (empty) {
    return (
      <Card className="p-8 text-center shadow-none" data-testid="empty-state">
        <Typography variant="description">{emptyText}</Typography>
      </Card>
    );
  }
  return <>{children}</>;
}

/** A labelled value in a details grid. */
export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <Typography variant="overline" className="block">
        {label}
      </Typography>
      <div className="text-sm text-fg">{children}</div>
    </div>
  );
}

/** Plain data table with a horizontal scroll on narrow screens. */
export function Table({ head, children, testId }: { head: ReactNode[]; children: ReactNode; testId?: string }) {
  return (
    <Card className="overflow-x-auto p-0 shadow-none">
      <table className="w-full min-w-[640px] text-sm" data-testid={testId}>
        <thead>
          <tr className="border-b border-border text-start">
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-fg-subtle">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </Card>
  );
}

export const td = 'px-4 py-3 align-middle';

/** "Load more" under a paged list (a shared `use…` hook built on useInfiniteQuery). Hidden on the last page. */
export function LoadMore({ query }: { query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown } }) {
  const { t } = useTranslation();
  if (!query.hasNextPage) return null;
  return (
    <div className="flex justify-center pt-4">
      <Button variant="outline" size="sm" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()} data-testid="load-more">
        {t('common.loadMore')}
      </Button>
    </div>
  );
}
