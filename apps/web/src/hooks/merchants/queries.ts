import { queryOptions } from "@tanstack/react-query";
import {
  getMerchant,
  getMerchantTaxSettings,
  listMerchants,
  type MerchantListQuery,
} from "../../api/merchants.js";
import {
  cursorInfiniteOptions,
  useScopedInfiniteQuery,
  useScopedQuery,
  withCursor,
} from "../../lib/queries.js";
import { freshness } from "../../lib/query-client.js";
import {
  keepPreviousWithin,
  type MerchantModeScope,
  type MerchantModeTarget,
  type MerchantScope,
  type SessionScope,
} from "../../lib/scope.js";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useMerchantModeScope,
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

export function merchantTaxSettingsOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
) {
  return queryOptions({
    queryKey: merchantKeys.taxSettings(scope),
    queryFn: ({ signal }) =>
      getMerchantTaxSettings(
        context.client,
        credentialFor(context, scope),
        scope,
        { signal },
      ),
    ...freshness.configuration,
  });
}

export function useMerchantTaxSettings(
  target: MerchantModeTarget | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);

  return useScopedQuery(
    scope,
    (s) => merchantTaxSettingsOptions(context, s),
    ["merchants", "tax-settings"],
  );
}