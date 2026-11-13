import type { QueryKey } from "@tanstack/react-query";
import type { WalletListQuery } from "../../api/wallets.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type WalletListFilters = Omit<WalletListQuery, "cursor">;

export const walletKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "wallets"],
  lists: (scope: MerchantModeScope): QueryKey => [...walletKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: WalletListQuery): QueryKey => [
    ...walletKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [...walletKeys.all(scope), "infinite"],
  infinite: (scope: MerchantModeScope, filters: WalletListFilters): QueryKey => [
    ...walletKeys.infiniteLists(scope),
    filters,
  ],
  /** Detail root; balance, limits and ledger entries live beneath it. */
  detail: (scope: MerchantModeScope, walletId: string): QueryKey => [
    ...walletKeys.all(scope),
    "detail",
    walletId,
  ],
  balance: (scope: MerchantModeScope, walletId: string): QueryKey => [
    ...walletKeys.detail(scope, walletId),
    "balance",
  ],
  limits: (scope: MerchantModeScope, walletId: string): QueryKey => [
    ...walletKeys.detail(scope, walletId),
    "limits",
  ],
};
