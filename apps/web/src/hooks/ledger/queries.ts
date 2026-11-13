import { queryOptions } from "@tanstack/react-query";
import {
  getLedgerTransaction,
  type LedgerTransactionListQuery,
  listLedgerTransactions,
  listWalletEntries,
  type WalletEntryListQuery,
} from "../../api/ledger.js";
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
  type LedgerTransactionListFilters,
  ledgerKeys,
  type WalletEntryListFilters,
} from "./keys.js";

export function ledgerTransactionListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: LedgerTransactionListQuery = {},
) {
  return queryOptions({
    queryKey: ledgerKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listLedgerTransactions(context.client, credentialFor(context, scope), scope, query, {
        signal,
      }),
    ...freshness.financial,
    placeholderData: keepPreviousWithin(ledgerKeys.lists(scope)),
  });
}

export function ledgerTransactionInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: LedgerTransactionListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: ledgerKeys.infinite(scope, filters),
    placeholderScope: ledgerKeys.infiniteLists(scope),
    staleTime: freshness.financial.staleTime,
    fetchPage: (cursor, signal) =>
      listLedgerTransactions(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function ledgerTransactionOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  transactionId: string,
) {
  return queryOptions({
    queryKey: ledgerKeys.detail(scope, transactionId),
    queryFn: ({ signal }) =>
      getLedgerTransaction(context.client, credentialFor(context, scope), scope, transactionId, {
        signal,
      }),
    ...freshness.financial,
  });
}

export function walletEntryListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  walletId: string,
  query: WalletEntryListQuery = {},
) {
  return queryOptions({
    queryKey: ledgerKeys.walletEntries(scope, walletId, query),
    queryFn: ({ signal }) =>
      listWalletEntries(context.client, credentialFor(context, scope), scope, walletId, query, {
        signal,
      }),
    ...freshness.financial,
    placeholderData: keepPreviousWithin(ledgerKeys.walletEntryLists(scope, walletId)),
  });
}

export function walletEntryInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  walletId: string,
  filters: WalletEntryListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: ledgerKeys.walletEntriesInfinite(scope, walletId, filters),
    placeholderScope: ledgerKeys.walletEntryInfiniteLists(scope, walletId),
    staleTime: freshness.financial.staleTime,
    fetchPage: (cursor, signal) =>
      listWalletEntries(
        context.client,
        credentialFor(context, scope),
        scope,
        walletId,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function useLedgerTransactions(
  target: MerchantModeTarget | null | undefined,
  query: LedgerTransactionListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => ledgerTransactionListOptions(context, s, query), [
    "ledger",
    "list",
  ]);
}

export function useInfiniteLedgerTransactions(
  target: MerchantModeTarget | null | undefined,
  filters: LedgerTransactionListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(
    scope,
    (s) => ledgerTransactionInfiniteOptions(context, s, filters),
    ["ledger", "infinite"],
  );
}

export function useLedgerTransaction(
  target: MerchantModeTarget | null | undefined,
  transactionId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && transactionId ? { scope, transactionId } : null,
    (args) => ledgerTransactionOptions(context, args.scope, args.transactionId),
    ["ledger", "detail"],
  );
}

export function useWalletEntries(
  target: MerchantModeTarget | null | undefined,
  walletId: string | null | undefined,
  query: WalletEntryListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && walletId ? { scope, walletId } : null,
    (args) => walletEntryListOptions(context, args.scope, args.walletId, query),
    ["ledger", "wallet-entries", "list"],
  );
}

export function useInfiniteWalletEntries(
  target: MerchantModeTarget | null | undefined,
  walletId: string | null | undefined,
  filters: WalletEntryListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(
    scope && walletId ? { scope, walletId } : null,
    (args) => walletEntryInfiniteOptions(context, args.scope, args.walletId, filters),
    ["ledger", "wallet-entries", "infinite"],
  );
}
