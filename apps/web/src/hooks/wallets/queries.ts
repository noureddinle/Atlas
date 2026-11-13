import { queryOptions } from "@tanstack/react-query";
import {
  getWallet,
  getWalletBalance,
  getWalletLimits,
  listWallets,
  type WalletListQuery,
} from "../../api/wallets.js";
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
import { type WalletListFilters, walletKeys } from "./keys.js";

export function walletListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: WalletListQuery = {},
) {
  return queryOptions({
    queryKey: walletKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listWallets(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.financial,
    placeholderData: keepPreviousWithin(walletKeys.lists(scope)),
  });
}

export function walletInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: WalletListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: walletKeys.infinite(scope, filters),
    placeholderScope: walletKeys.infiniteLists(scope),
    staleTime: freshness.financial.staleTime,
    fetchPage: (cursor, signal) =>
      listWallets(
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

export function walletOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  walletId: string,
) {
  return queryOptions({
    queryKey: walletKeys.detail(scope, walletId),
    queryFn: ({ signal }) =>
      getWallet(context.client, credentialFor(context, scope), scope, walletId, { signal }),
    ...freshness.financial,
  });
}

/** Balances are decimal centime strings; never convert them to numbers. */
export function walletBalanceOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  walletId: string,
) {
  return queryOptions({
    queryKey: walletKeys.balance(scope, walletId),
    queryFn: ({ signal }) =>
      getWalletBalance(context.client, credentialFor(context, scope), scope, walletId, { signal }),
    ...freshness.financial,
  });
}

/** Limits follow partner verification levels, which change rarely. */
export function walletLimitsOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  walletId: string,
) {
  return queryOptions({
    queryKey: walletKeys.limits(scope, walletId),
    queryFn: ({ signal }) =>
      getWalletLimits(context.client, credentialFor(context, scope), scope, walletId, { signal }),
    ...freshness.records,
  });
}

export function useWallets(
  target: MerchantModeTarget | null | undefined,
  query: WalletListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => walletListOptions(context, s, query), ["wallets", "list"]);
}

export function useInfiniteWallets(
  target: MerchantModeTarget | null | undefined,
  filters: WalletListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => walletInfiniteOptions(context, s, filters), [
    "wallets",
    "infinite",
  ]);
}

export function useWallet(
  target: MerchantModeTarget | null | undefined,
  walletId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && walletId ? { scope, walletId } : null,
    (args) => walletOptions(context, args.scope, args.walletId),
    ["wallets", "detail"],
  );
}

export function useWalletBalance(
  target: MerchantModeTarget | null | undefined,
  walletId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && walletId ? { scope, walletId } : null,
    (args) => walletBalanceOptions(context, args.scope, args.walletId),
    ["wallets", "balance"],
  );
}

export function useWalletLimits(
  target: MerchantModeTarget | null | undefined,
  walletId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && walletId ? { scope, walletId } : null,
    (args) => walletLimitsOptions(context, args.scope, args.walletId),
    ["wallets", "limits"],
  );
}
