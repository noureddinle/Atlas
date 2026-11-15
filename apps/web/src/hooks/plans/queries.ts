"use client";

import { queryOptions } from "@tanstack/react-query";
import { getPlan, listPlans, type PlanListQuery } from "../../api/plans";
import {
  cursorInfiniteOptions,
  useScopedInfiniteQuery,
  useScopedQuery,
  withCursor,
} from "../../lib/queries";
import { freshness } from "../../lib/query-client";
import {
  keepPreviousWithin,
  type MerchantModeScope,
  type MerchantModeTarget,
} from "../../lib/scope";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useMerchantModeScope,
} from "../../lib/session-provider";
import { type PlanListFilters, planKeys } from "./keys";

export function planListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  productId: string,
  query: PlanListQuery = {},
) {
  return queryOptions({
    queryKey: planKeys.list(scope, productId, query),
    queryFn: ({ signal }) =>
      listPlans(context.client, credentialFor(context, scope), scope, productId, query, { signal }),
    ...freshness.configuration,
    placeholderData: keepPreviousWithin(planKeys.lists(scope, productId)),
  });
}

export function planInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  productId: string,
  filters: PlanListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: planKeys.infinite(scope, productId, filters),
    placeholderScope: planKeys.infiniteLists(scope, productId),
    staleTime: freshness.configuration.staleTime,
    fetchPage: (cursor, signal) =>
      listPlans(
        context.client,
        credentialFor(context, scope),
        scope,
        productId,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function planOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  productId: string,
  planId: string,
) {
  return queryOptions({
    queryKey: planKeys.detail(scope, productId, planId),
    queryFn: ({ signal }) =>
      getPlan(context.client, credentialFor(context, scope), scope, productId, planId, { signal }),
    ...freshness.configuration,
  });
}

export function usePlans(
  target: MerchantModeTarget | null | undefined,
  productId: string | null | undefined,
  query: PlanListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && productId ? { scope, productId } : null,
    (args) => planListOptions(context, args.scope, args.productId, query),
    ["plans", "list"],
  );
}

export function useInfinitePlans(
  target: MerchantModeTarget | null | undefined,
  productId: string | null | undefined,
  filters: PlanListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(
    scope && productId ? { scope, productId } : null,
    (args) => planInfiniteOptions(context, args.scope, args.productId, filters),
    ["plans", "infinite"],
  );
}

export function usePlan(
  target: MerchantModeTarget | null | undefined,
  productId: string | null | undefined,
  planId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && productId && planId ? { scope, productId, planId } : null,
    (args) => planOptions(context, args.scope, args.productId, args.planId),
    ["plans", "detail"],
  );
}
