"use client";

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
import type { ApiRequestError } from "../api/errors";
import { keepPreviousWithin } from "./scope";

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

export function withCursor<TQuery extends object>(query: TQuery, cursor: string | null) {
  return cursor === null ? query : { ...query, cursor };
}

export function cursorInfiniteOptions<TPage extends CursorPage, TKey extends QueryKey>(options: {
  queryKey: TKey;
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
