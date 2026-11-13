import type { QueryKey } from "@tanstack/react-query";
import type { PayoutListQuery, PayoutQuoteQuery } from "../../api/payouts.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type PayoutListFilters = Omit<PayoutListQuery, "cursor">;

export const payoutKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "payouts"],
  /** Every quote input is response-affecting, so the full query is part of the key. */
  quotes: (scope: MerchantModeScope): QueryKey => [...payoutKeys.all(scope), "quote"],
  quote: (scope: MerchantModeScope, query: PayoutQuoteQuery): QueryKey => [
    ...payoutKeys.quotes(scope),
    query,
  ],
  lists: (scope: MerchantModeScope): QueryKey => [...payoutKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: PayoutListQuery): QueryKey => [
    ...payoutKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [...payoutKeys.all(scope), "infinite"],
  infinite: (scope: MerchantModeScope, filters: PayoutListFilters): QueryKey => [
    ...payoutKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantModeScope, payoutId: string): QueryKey => [
    ...payoutKeys.all(scope),
    "detail",
    payoutId,
  ],
};
