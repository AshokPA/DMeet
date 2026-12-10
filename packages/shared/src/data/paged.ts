import { useInfiniteQuery } from '@tanstack/react-query';
import type { Page } from '@dmeet/contracts';

/** One list loaded a page at a time ("Load more"); `items` is every page so far. */
export function usePaged<T>(key: readonly unknown[], fetchPage: (cursor?: string) => Promise<Page<T>>, opts: { enabled?: boolean; refetchInterval?: number } = {}) {
  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    ...opts,
  });
  return { ...query, items: query.data?.pages.flatMap((p) => p.items) ?? [] };
}

export type Callbacks<T> = { onSuccess?: (data: T) => void };
