import { queryOptions } from "@tanstack/react-query";
import { getMembership, listMemberships, type MembershipListQuery } from "../../api/memberships.js";
import {
  cursorInfiniteOptions,
  useScopedInfiniteQuery,
  useScopedQuery,
  withCursor,
} from "../../lib/queries.js";
import { freshness } from "../../lib/query-client.js";
import { keepPreviousWithin, type MerchantScope } from "../../lib/scope.js";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useMerchantScope,
} from "../../lib/session-provider.js";
import { type MembershipListFilters, membershipKeys } from "./keys.js";

export function membershipListOptions(
  context: ApiContextValue,
  scope: MerchantScope,
  query: MembershipListQuery = {},
) {
  return queryOptions({
    queryKey: membershipKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listMemberships(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.records,
    placeholderData: keepPreviousWithin(membershipKeys.lists(scope)),
  });
}

export function membershipInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantScope,
  filters: MembershipListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: membershipKeys.infinite(scope, filters),
    placeholderScope: membershipKeys.infiniteLists(scope),
    staleTime: freshness.records.staleTime,
    fetchPage: (cursor, signal) =>
      listMemberships(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function membershipOptions(context: ApiContextValue, scope: MerchantScope, userId: string) {
  return queryOptions({
    queryKey: membershipKeys.detail(scope, userId),
    queryFn: ({ signal }) =>
      getMembership(context.client, credentialFor(context, scope), scope, userId, { signal }),
    ...freshness.records,
  });
}

export function useMemberships(
  merchantId: string | null | undefined,
  query: MembershipListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedQuery(scope, (s) => membershipListOptions(context, s, query), [
    "members",
    "list",
  ]);
}

export function useInfiniteMemberships(
  merchantId: string | null | undefined,
  filters: MembershipListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedInfiniteQuery(scope, (s) => membershipInfiniteOptions(context, s, filters), [
    "members",
    "infinite",
  ]);
}

export function useMembership(
  merchantId: string | null | undefined,
  userId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedQuery(
    scope && userId ? { scope, userId } : null,
    (args) => membershipOptions(context, args.scope, args.userId),
    ["members", "detail"],
  );
}
