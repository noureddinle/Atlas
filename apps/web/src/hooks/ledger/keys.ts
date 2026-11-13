import type { QueryKey } from "@tanstack/react-query";
import type { LedgerTransactionListQuery, WalletEntryListQuery } from "../../api/ledger.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";
import { walletKeys } from "../wallets/keys.js";

export type LedgerTransactionListFilters = Omit<LedgerTransactionListQuery, "cursor">;
export type WalletEntryListFilters = Omit<WalletEntryListQuery, "cursor">;

export const ledgerKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "ledger"],
  lists: (scope: MerchantModeScope): QueryKey => [...ledgerKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: LedgerTransactionListQuery): QueryKey => [
    ...ledgerKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [...ledgerKeys.all(scope), "infinite"],
  infinite: (scope: MerchantModeScope, filters: LedgerTransactionListFilters): QueryKey => [
    ...ledgerKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantModeScope, transactionId: string): QueryKey => [
    ...ledgerKeys.all(scope),
    "detail",
    transactionId,
  ],
  /** Wallet entries sit beneath the wallet's detail root, so wallet invalidation covers them. */
  walletEntryLists: (scope: MerchantModeScope, walletId: string): QueryKey => [
    ...walletKeys.detail(scope, walletId),
    "entries",
    "list",
  ],
  walletEntries: (
    scope: MerchantModeScope,
    walletId: string,
    query: WalletEntryListQuery,
  ): QueryKey => [...ledgerKeys.walletEntryLists(scope, walletId), query],
  walletEntryInfiniteLists: (scope: MerchantModeScope, walletId: string): QueryKey => [
    ...walletKeys.detail(scope, walletId),
    "entries",
    "infinite",
  ],
  walletEntriesInfinite: (
    scope: MerchantModeScope,
    walletId: string,
    filters: WalletEntryListFilters,
  ): QueryKey => [...ledgerKeys.walletEntryInfiniteLists(scope, walletId), filters],
};
