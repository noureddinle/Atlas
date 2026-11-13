import { queryOptions } from "@tanstack/react-query";
import {
  getSubscription,
  listSubscriptions,
  type SubscriptionListQuery,
} from "../../api/subscriptions.js";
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
import { type SubscriptionListFilters, subscriptionKeys } from "./keys.js";

export function subscriptionListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: SubscriptionListQuery = {},
) {
  return queryOptions({
    queryKey: subscriptionKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listSubscriptions(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.records,
    placeholderData: keepPreviousWithin(subscriptionKeys.lists(scope)),
  });
}

export function subscriptionInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: SubscriptionListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: subscriptionKeys.infinite(scope, filters),
    placeholderScope: subscriptionKeys.infiniteLists(scope),
    staleTime: freshness.records.staleTime,
    fetchPage: (cursor, signal) =>
      listSubscriptions(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function subscriptionOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  subscriptionId: string,
) {
  return queryOptions({
    queryKey: subscriptionKeys.detail(scope, subscriptionId),
    queryFn: ({ signal }) =>
      getSubscription(context.client, credentialFor(context, scope), scope, subscriptionId, {
        signal,
      }),
    ...freshness.records,
  });
}

export function useSubscriptions(
  target: MerchantModeTarget | null | undefined,
  query: SubscriptionListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => subscriptionListOptions(context, s, query), [
    "subscriptions",
    "list",
  ]);
}

export function useInfiniteSubscriptions(
  target: MerchantModeTarget | null | undefined,
  filters: SubscriptionListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => subscriptionInfiniteOptions(context, s, filters), [
    "subscriptions",
    "infinite",
  ]);
}

export function useSubscription(
  target: MerchantModeTarget | null | undefined,
  subscriptionId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && subscriptionId ? { scope, subscriptionId } : null,
    (args) => subscriptionOptions(context, args.scope, args.subscriptionId),
    ["subscriptions", "detail"],
  );
}
