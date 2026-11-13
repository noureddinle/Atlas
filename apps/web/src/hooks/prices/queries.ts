import { queryOptions } from "@tanstack/react-query";
import { getPrice, listPrices, type PriceListQuery } from "../../api/prices.js";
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
} from "../../lib/scope.js";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useMerchantModeScope,
} from "../../lib/session-provider.js";
import { type PriceListFilters, priceKeys } from "./keys.js";

export function priceListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  productId: string,
  query: PriceListQuery = {},
) {
  return queryOptions({
    queryKey: priceKeys.list(scope, productId, query),
    queryFn: ({ signal }) =>
      listPrices(context.client, credentialFor(context, scope), scope, productId, query, {
        signal,
      }),
    ...freshness.configuration,
    placeholderData: keepPreviousWithin(priceKeys.lists(scope, productId)),
  });
}

export function priceInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  productId: string,
  filters: PriceListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: priceKeys.infinite(scope, productId, filters),
    placeholderScope: priceKeys.infiniteLists(scope, productId),
    staleTime: freshness.configuration.staleTime,
    fetchPage: (cursor, signal) =>
      listPrices(
        context.client,
        credentialFor(context, scope),
        scope,
        productId,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function priceOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  productId: string,
  priceId: string,
) {
  return queryOptions({
    queryKey: priceKeys.detail(scope, productId, priceId),
    queryFn: ({ signal }) =>
      getPrice(context.client, credentialFor(context, scope), scope, productId, priceId, {
        signal,
      }),
    ...freshness.configuration,
  });
}

export function usePrices(
  target: MerchantModeTarget | null | undefined,
  productId: string | null | undefined,
  query: PriceListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && productId ? { scope, productId } : null,
    (args) => priceListOptions(context, args.scope, args.productId, query),
    ["prices", "list"],
  );
}

export function useInfinitePrices(
  target: MerchantModeTarget | null | undefined,
  productId: string | null | undefined,
  filters: PriceListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(
    scope && productId ? { scope, productId } : null,
    (args) => priceInfiniteOptions(context, args.scope, args.productId, filters),
    ["prices", "infinite"],
  );
}

export function usePrice(
  target: MerchantModeTarget | null | undefined,
  productId: string | null | undefined,
  priceId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && productId && priceId ? { scope, productId, priceId } : null,
    (args) => priceOptions(context, args.scope, args.productId, args.priceId),
    ["prices", "detail"],
  );
}
