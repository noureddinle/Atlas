import { queryOptions } from "@tanstack/react-query";
import {
  type CheckoutSessionListQuery,
  getCheckoutSession,
  getPublicCheckout,
  listCheckoutSessions,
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
import {
  type CheckoutSessionListFilters,
  checkoutSessionKeys,
  publicCheckoutKeys,
} from "./keys.js";

export function checkoutSessionListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: CheckoutSessionListQuery = {},
) {
  return queryOptions({
    queryKey: checkoutSessionKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listCheckoutSessions(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.records,
    placeholderData: keepPreviousWithin(checkoutSessionKeys.lists(scope)),
  });
}

export function checkoutSessionInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: CheckoutSessionListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: checkoutSessionKeys.infinite(scope, filters),
    placeholderScope: checkoutSessionKeys.infiniteLists(scope),
    staleTime: freshness.records.staleTime,
    fetchPage: (cursor, signal) =>
      listCheckoutSessions(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function checkoutSessionOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  checkoutSessionId: string,
) {
  return queryOptions({
    queryKey: checkoutSessionKeys.detail(scope, checkoutSessionId),
    queryFn: ({ signal }) =>
      getCheckoutSession(context.client, credentialFor(context, scope), scope, checkoutSessionId, {
        signal,
      }),
    ...freshness.records,
  });
}

/** Public checkout reflects live payment state, so it is always revalidated. */
export function publicCheckoutOptions(context: ApiContextValue, checkoutToken: string) {
  return queryOptions({
    queryKey: publicCheckoutKeys.detail(checkoutToken),
    queryFn: ({ signal }) => getPublicCheckout(context.client, checkoutToken, { signal }),
    staleTime: 0,
  });
}

export function useCheckoutSessions(
  target: MerchantModeTarget | null | undefined,
  query: CheckoutSessionListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => checkoutSessionListOptions(context, s, query), [
    "checkout-sessions",
    "list",
  ]);
}

export function useInfiniteCheckoutSessions(
  target: MerchantModeTarget | null | undefined,
  filters: CheckoutSessionListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => checkoutSessionInfiniteOptions(context, s, filters), [
    "checkout-sessions",
    "infinite",
  ]);
}

export function useCheckoutSession(
  target: MerchantModeTarget | null | undefined,
  checkoutSessionId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && checkoutSessionId ? { scope, checkoutSessionId } : null,
    (args) => checkoutSessionOptions(context, args.scope, args.checkoutSessionId),
    ["checkout-sessions", "detail"],
  );
}

/** Public checkout page read (`/c/:token`); authorized by the capability token, not a session. */
export function usePublicCheckout(checkoutToken: string | null | undefined) {
  const context = useApiContext();
  return useScopedQuery(
    checkoutToken ? { checkoutToken } : null,
    (args) => publicCheckoutOptions(context, args.checkoutToken),
    ["public", "checkout"],
  );
}
