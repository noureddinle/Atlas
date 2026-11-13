import type { QueryKey } from "@tanstack/react-query";
import type { RefundListQuery } from "../../api/refunds.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type RefundListFilters = Omit<RefundListQuery, "cursor">;

export const refundKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "refunds"],
  lists: (scope: MerchantModeScope): QueryKey => [...refundKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: RefundListQuery): QueryKey => [
    ...refundKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [...refundKeys.all(scope), "infinite"],
  infinite: (scope: MerchantModeScope, filters: RefundListFilters): QueryKey => [
    ...refundKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantModeScope, refundId: string): QueryKey => [
    ...refundKeys.all(scope),
    "detail",
    refundId,
  ],
};
