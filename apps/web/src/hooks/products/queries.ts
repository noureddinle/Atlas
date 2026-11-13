import { queryOptions } from "@tanstack/react-query";
import { getProduct, listProducts, type ProductListQuery } from "../../api/products.js";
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
import { type ProductListFilters, productKeys } from "./keys.js";

export function productListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: ProductListQuery = {},
) {
  return queryOptions({
    queryKey: productKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listProducts(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.configuration,
    placeholderData: keepPreviousWithin(productKeys.lists(scope)),
  });
}

export function productInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: ProductListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: productKeys.infinite(scope, filters),
    placeholderScope: productKeys.infiniteLists(scope),
    staleTime: freshness.configuration.staleTime,
    fetchPage: (cursor, signal) =>
      listProducts(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        {
          signal,
        },
      ),
  });
}

export function productOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  productId: string,
) {
  return queryOptions({
    queryKey: productKeys.detail(scope, productId),
    queryFn: ({ signal }) =>
      getProduct(context.client, credentialFor(context, scope), scope, productId, { signal }),
    ...freshness.configuration,
  });
}

export function useProducts(
  target: MerchantModeTarget | null | undefined,
  query: ProductListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => productListOptions(context, s, query), ["products", "list"]);
}

export function useInfiniteProducts(
  target: MerchantModeTarget | null | undefined,
  filters: ProductListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => productInfiniteOptions(context, s, filters), [
    "products",
    "infinite",
  ]);
}

export function useProduct(
  target: MerchantModeTarget | null | undefined,
  productId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && productId ? { scope, productId } : null,
    (args) => productOptions(context, args.scope, args.productId),
    ["products", "detail"],
  );
}
