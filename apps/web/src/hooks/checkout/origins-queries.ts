import { queryOptions } from "@tanstack/react-query";
import {
  type CheckoutOriginListQuery,
  getCheckoutOrigin,
  listCheckoutOrigins,
} from "../../api/checkout.js";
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
import { type CheckoutOriginListFilters, checkoutOriginKeys } from "./origins-keys.js";

export function checkoutOriginListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: CheckoutOriginListQuery = {},
) {
  return queryOptions({
    queryKey: checkoutOriginKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listCheckoutOrigins(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.configuration,
    placeholderData: keepPreviousWithin(checkoutOriginKeys.lists(scope)),
  });
}

export function checkoutOriginInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: CheckoutOriginListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: checkoutOriginKeys.infinite(scope, filters),
    placeholderScope: checkoutOriginKeys.infiniteLists(scope),
    staleTime: freshness.configuration.staleTime,
    fetchPage: (cursor, signal) =>
      listCheckoutOrigins(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function checkoutOriginOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  checkoutOriginId: string,
) {
  return queryOptions({
    queryKey: checkoutOriginKeys.detail(scope, checkoutOriginId),
    queryFn: ({ signal }) =>
      getCheckoutOrigin(context.client, credentialFor(context, scope), scope, checkoutOriginId, {
        signal,
      }),
    ...freshness.configuration,
  });
}

export function useCheckoutOrigins(
  target: MerchantModeTarget | null | undefined,
  query: CheckoutOriginListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => checkoutOriginListOptions(context, s, query), [
    "checkout-origins",
    "list",
  ]);
}

export function useInfiniteCheckoutOrigins(
  target: MerchantModeTarget | null | undefined,
  filters: CheckoutOriginListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => checkoutOriginInfiniteOptions(context, s, filters), [
    "checkout-origins",
    "infinite",
  ]);
}

export function useCheckoutOrigin(
  target: MerchantModeTarget | null | undefined,
  checkoutOriginId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && checkoutOriginId ? { scope, checkoutOriginId } : null,
    (args) => checkoutOriginOptions(context, args.scope, args.checkoutOriginId),
    ["checkout-origins", "detail"],
  );
}
