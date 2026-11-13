import { queryOptions } from "@tanstack/react-query";
import { getMerchant, listMerchants, type MerchantListQuery } from "../../api/merchants.js";
import {
  cursorInfiniteOptions,
  useScopedInfiniteQuery,
  useScopedQuery,
  withCursor,
} from "../../lib/queries.js";
import { freshness } from "../../lib/query-client.js";
import { keepPreviousWithin, type MerchantScope, type SessionScope } from "../../lib/scope.js";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useMerchantScope,
  useSessionScope,
} from "../../lib/session-provider.js";
import { type MerchantListFilters, merchantKeys } from "./keys.js";

export function merchantListOptions(
  context: ApiContextValue,
  scope: SessionScope,
  query: MerchantListQuery = {},
) {
  return queryOptions({
    queryKey: merchantKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listMerchants(context.client, credentialFor(context, scope), query, { signal }),
    ...freshness.records,
    placeholderData: keepPreviousWithin(merchantKeys.lists(scope)),
  });
}

export function merchantInfiniteOptions(
  context: ApiContextValue,
  scope: SessionScope,
  filters: MerchantListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: merchantKeys.infinite(scope, filters),
    placeholderScope: merchantKeys.infiniteLists(scope),
    staleTime: freshness.records.staleTime,
    fetchPage: (cursor, signal) =>
      listMerchants(context.client, credentialFor(context, scope), withCursor(filters, cursor), {
        signal,
      }),
  });
}

export function merchantOptions(context: ApiContextValue, scope: MerchantScope) {
  return queryOptions({
    queryKey: merchantKeys.detail(scope),
    queryFn: ({ signal }) =>
      getMerchant(context.client, credentialFor(context, scope), scope, { signal }),
    ...freshness.records,
  });
}

export function useMerchants(query: MerchantListQuery = {}) {
  const context = useApiContext();
  const scope = useSessionScope();
  return useScopedQuery(scope, (s) => merchantListOptions(context, s, query), [
    "merchants",
    "list",
  ]);
}

export function useInfiniteMerchants(filters: MerchantListFilters = {}) {
  const context = useApiContext();
  const scope = useSessionScope();
  return useScopedInfiniteQuery(scope, (s) => merchantInfiniteOptions(context, s, filters), [
    "merchants",
    "infinite",
  ]);
}

export function useMerchant(merchantId: string | null | undefined) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedQuery(scope, (s) => merchantOptions(context, s), ["merchants", "detail"]);
}
