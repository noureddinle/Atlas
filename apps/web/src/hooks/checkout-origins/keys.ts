import type { QueryKey } from "@tanstack/react-query";
import type { CheckoutOriginListQuery } from "../../api/checkout-origins.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type CheckoutOriginListFilters = Omit<CheckoutOriginListQuery, "cursor">;

export const checkoutOriginKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "checkout-origins"],
  lists: (scope: MerchantModeScope): QueryKey => [...checkoutOriginKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: CheckoutOriginListQuery): QueryKey => [
    ...checkoutOriginKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [
    ...checkoutOriginKeys.all(scope),
    "infinite",
  ],
  infinite: (scope: MerchantModeScope, filters: CheckoutOriginListFilters): QueryKey => [
    ...checkoutOriginKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantModeScope, checkoutOriginId: string): QueryKey => [
    ...checkoutOriginKeys.all(scope),
    "detail",
    checkoutOriginId,
  ],
};
