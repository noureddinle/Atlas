import {
  type InfiniteData,
  infiniteQueryOptions,
  type QueryKey,
  skipToken,
  type UseInfiniteQueryOptions,
  type UseInfiniteQueryResult,
  type UseQueryOptions,
  type UseQueryResult,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import type { ApiRequestError } from "../api/errors.js";
import { keepPreviousWithin } from "./scope.js";

export type ScopedQueryOptions<TData> = UseQueryOptions<TData, ApiRequestError, TData, QueryKey>;

export interface CursorPage {
  readonly nextCursor: string | null;
}

export type CursorPages<TPage> = InfiniteData<TPage, string | null>;

export type ScopedInfiniteQueryOptions<TPage> = UseInfiniteQueryOptions<
  TPage,
  ApiRequestError,
  CursorPages<TPage>,
  QueryKey,
  string | null
>;

function disabledKey(label: readonly string[]): QueryKey {
  return ["disabled", ...label];
}

/**
 * Runs `build(args)` once every required scope part and identifier exists;
 * until then the query is disabled and holds no data.
 */
export function useScopedQuery<TArgs, TData>(
  args: TArgs | null,
  build: (args: TArgs) => ScopedQueryOptions<TData>,
  label: readonly string[],
): UseQueryResult<TData, ApiRequestError> {
  return useQuery<TData, ApiRequestError, TData, QueryKey>(
    args === null ? { queryKey: disabledKey(label), queryFn: skipToken } : build(args),
  );
}

export function useScopedInfiniteQuery<TArgs, TPage>(
  args: TArgs | null,
  build: (args: TArgs) => ScopedInfiniteQueryOptions<TPage>,
  label: readonly string[],
): UseInfiniteQueryResult<CursorPages<TPage>, ApiRequestError> {
  return useInfiniteQuery<TPage, ApiRequestError, CursorPages<TPage>, QueryKey, string | null>(
    args === null
      ? {
          queryKey: disabledKey(label),
          queryFn: skipToken,
          initialPageParam: null,
          getNextPageParam: () => null,
        }
      : build(args),
  );
}

/** Adds the server-issued cursor without inventing offsets; the first page has none. */
export function withCursor<TQuery extends object>(query: TQuery, cursor: string | null) {
  return cursor === null ? query : { ...query, cursor };
}

/**
 * Infinite list following the API's `{ items, nextCursor }` contract. Pages
 * continue while `nextCursor` is a string and stop when it is null.
 */
export function cursorInfiniteOptions<TPage extends CursorPage, TKey extends QueryKey>(options: {
  queryKey: TKey;
  /** Prefix that bounds placeholder reuse, normally the resource's infinite-list key. */
  placeholderScope: QueryKey;
  staleTime: number;
  fetchPage: (cursor: string | null, signal: AbortSignal) => Promise<TPage>;
}) {
  return infiniteQueryOptions<TPage, ApiRequestError, CursorPages<TPage>, TKey, string | null>({
    queryKey: options.queryKey,
    queryFn: ({ pageParam, signal }) => options.fetchPage(pageParam, signal),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: options.staleTime,
    placeholderData: keepPreviousWithin(options.placeholderScope),
  });
}
