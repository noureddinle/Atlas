import { queryOptions } from "@tanstack/react-query";
import {
  getPayout,
  getPayoutQuote,
  listPayouts,
  type PayoutListQuery,
  type PayoutQuoteQuery,
} from "../../api/payouts.js";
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
import { type PayoutListFilters, payoutKeys } from "./keys.js";

/**
 * Quotes never use placeholder data: a fee quoted for another amount or
 * destination must not be shown while the new quote loads.
 */
export function payoutQuoteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: PayoutQuoteQuery,
) {
  return queryOptions({
    queryKey: payoutKeys.quote(scope, query),
    queryFn: ({ signal }) =>
      getPayoutQuote(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.financial,
  });
}

export function payoutListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: PayoutListQuery = {},
) {
  return queryOptions({
    queryKey: payoutKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listPayouts(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.financial,
    placeholderData: keepPreviousWithin(payoutKeys.lists(scope)),
  });
}

export function payoutInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: PayoutListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: payoutKeys.infinite(scope, filters),
    placeholderScope: payoutKeys.infiniteLists(scope),
    staleTime: freshness.financial.staleTime,
    fetchPage: (cursor, signal) =>
      listPayouts(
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

export function payoutOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  payoutId: string,
) {
  return queryOptions({
    queryKey: payoutKeys.detail(scope, payoutId),
    queryFn: ({ signal }) =>
      getPayout(context.client, credentialFor(context, scope), scope, payoutId, { signal }),
    ...freshness.financial,
  });
}

function completeQuote(
  draft: Partial<PayoutQuoteQuery> | null | undefined,
): PayoutQuoteQuery | null {
  if (!draft?.walletId || !draft.bankAccountId || !draft.amountMinor || !draft.currency)
    return null;
  return {
    walletId: draft.walletId,
    bankAccountId: draft.bankAccountId,
    amountMinor: draft.amountMinor,
    currency: draft.currency,
  };
}

/** Disabled until wallet, bank account, amount and currency are all present. */
export function usePayoutQuote(
  target: MerchantModeTarget | null | undefined,
  draft: Partial<PayoutQuoteQuery> | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  const query = completeQuote(draft);
  return useScopedQuery(
    scope && query ? { scope, query } : null,
    (args) => payoutQuoteOptions(context, args.scope, args.query),
    ["payouts", "quote"],
  );
}

export function usePayouts(
  target: MerchantModeTarget | null | undefined,
  query: PayoutListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => payoutListOptions(context, s, query), ["payouts", "list"]);
}

export function useInfinitePayouts(
  target: MerchantModeTarget | null | undefined,
  filters: PayoutListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => payoutInfiniteOptions(context, s, filters), [
    "payouts",
    "infinite",
  ]);
}

export function usePayout(
  target: MerchantModeTarget | null | undefined,
  payoutId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && payoutId ? { scope, payoutId } : null,
    (args) => payoutOptions(context, args.scope, args.payoutId),
    ["payouts", "detail"],
  );
}
