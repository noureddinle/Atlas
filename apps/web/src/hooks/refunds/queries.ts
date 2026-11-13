import { queryOptions } from "@tanstack/react-query";
import { getRefund, listRefunds, type RefundListQuery } from "../../api/refunds.js";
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
import { type RefundListFilters, refundKeys } from "./keys.js";

export function refundListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: RefundListQuery = {},
) {
  return queryOptions({
    queryKey: refundKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listRefunds(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.financial,
    placeholderData: keepPreviousWithin(refundKeys.lists(scope)),
  });
}

export function refundInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: RefundListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: refundKeys.infinite(scope, filters),
    placeholderScope: refundKeys.infiniteLists(scope),
    staleTime: freshness.financial.staleTime,
    fetchPage: (cursor, signal) =>
      listRefunds(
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

export function refundOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  refundId: string,
) {
  return queryOptions({
    queryKey: refundKeys.detail(scope, refundId),
    queryFn: ({ signal }) =>
      getRefund(context.client, credentialFor(context, scope), scope, refundId, { signal }),
    ...freshness.financial,
  });
}

/** Filter by `paymentId` to list one payment's refunds. */
export function useRefunds(
  target: MerchantModeTarget | null | undefined,
  query: RefundListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => refundListOptions(context, s, query), ["refunds", "list"]);
}

export function useInfiniteRefunds(
  target: MerchantModeTarget | null | undefined,
  filters: RefundListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => refundInfiniteOptions(context, s, filters), [
    "refunds",
    "infinite",
  ]);
}

export function useRefund(
  target: MerchantModeTarget | null | undefined,
  refundId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && refundId ? { scope, refundId } : null,
    (args) => refundOptions(context, args.scope, args.refundId),
    ["refunds", "detail"],
  );
}
