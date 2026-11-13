import { queryOptions } from "@tanstack/react-query";
import {
  getSettlement,
  listSettlementLines,
  listSettlements,
  type SettlementLineListQuery,
  type SettlementListQuery,
} from "../../api/settlements.js";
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
  type SettlementLineListFilters,
  type SettlementListFilters,
  settlementKeys,
} from "./keys.js";

export function settlementListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: SettlementListQuery = {},
) {
  return queryOptions({
    queryKey: settlementKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listSettlements(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.financial,
    placeholderData: keepPreviousWithin(settlementKeys.lists(scope)),
  });
}

export function settlementInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: SettlementListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: settlementKeys.infinite(scope, filters),
    placeholderScope: settlementKeys.infiniteLists(scope),
    staleTime: freshness.financial.staleTime,
    fetchPage: (cursor, signal) =>
      listSettlements(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function settlementOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  settlementId: string,
) {
  return queryOptions({
    queryKey: settlementKeys.detail(scope, settlementId),
    queryFn: ({ signal }) =>
      getSettlement(context.client, credentialFor(context, scope), scope, settlementId, { signal }),
    ...freshness.financial,
  });
}

export function settlementLineListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  settlementId: string,
  query: SettlementLineListQuery = {},
) {
  return queryOptions({
    queryKey: settlementKeys.lines(scope, settlementId, query),
    queryFn: ({ signal }) =>
      listSettlementLines(
        context.client,
        credentialFor(context, scope),
        scope,
        settlementId,
        query,
        {
          signal,
        },
      ),
    ...freshness.financial,
    placeholderData: keepPreviousWithin(settlementKeys.lineLists(scope, settlementId)),
  });
}

export function settlementLineInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  settlementId: string,
  filters: SettlementLineListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: settlementKeys.linesInfinite(scope, settlementId, filters),
    placeholderScope: settlementKeys.lineInfiniteLists(scope, settlementId),
    staleTime: freshness.financial.staleTime,
    fetchPage: (cursor, signal) =>
      listSettlementLines(
        context.client,
        credentialFor(context, scope),
        scope,
        settlementId,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function useSettlements(
  target: MerchantModeTarget | null | undefined,
  query: SettlementListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => settlementListOptions(context, s, query), [
    "settlements",
    "list",
  ]);
}

export function useInfiniteSettlements(
  target: MerchantModeTarget | null | undefined,
  filters: SettlementListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => settlementInfiniteOptions(context, s, filters), [
    "settlements",
    "infinite",
  ]);
}

export function useSettlement(
  target: MerchantModeTarget | null | undefined,
  settlementId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && settlementId ? { scope, settlementId } : null,
    (args) => settlementOptions(context, args.scope, args.settlementId),
    ["settlements", "detail"],
  );
}

export function useSettlementLines(
  target: MerchantModeTarget | null | undefined,
  settlementId: string | null | undefined,
  query: SettlementLineListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && settlementId ? { scope, settlementId } : null,
    (args) => settlementLineListOptions(context, args.scope, args.settlementId, query),
    ["settlements", "lines", "list"],
  );
}

export function useInfiniteSettlementLines(
  target: MerchantModeTarget | null | undefined,
  settlementId: string | null | undefined,
  filters: SettlementLineListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(
    scope && settlementId ? { scope, settlementId } : null,
    (args) => settlementLineInfiniteOptions(context, args.scope, args.settlementId, filters),
    ["settlements", "lines", "infinite"],
  );
}
