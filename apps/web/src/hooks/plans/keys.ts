import type { QueryKey } from "@tanstack/react-query";
import type { PlanListQuery } from "../../api/plans.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type PlanListFilters = Omit<PlanListQuery, "cursor">;

/** Plans are nested beneath a product, so every key carries the product id. */
export const planKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "plans"],
  product: (scope: MerchantModeScope, productId: string): QueryKey => [
    ...planKeys.all(scope),
    productId,
  ],
  lists: (scope: MerchantModeScope, productId: string): QueryKey => [
    ...planKeys.product(scope, productId),
    "list",
  ],
  list: (scope: MerchantModeScope, productId: string, query: PlanListQuery): QueryKey => [
    ...planKeys.lists(scope, productId),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope, productId: string): QueryKey => [
    ...planKeys.product(scope, productId),
    "infinite",
  ],
  infinite: (scope: MerchantModeScope, productId: string, filters: PlanListFilters): QueryKey => [
    ...planKeys.infiniteLists(scope, productId),
    filters,
  ],
  detail: (scope: MerchantModeScope, productId: string, planId: string): QueryKey => [
    ...planKeys.product(scope, productId),
    "detail",
    planId,
  ],
};
