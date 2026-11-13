import type { QueryKey } from "@tanstack/react-query";
import type { CheckoutSessionListQuery } from "../../api/checkout.js";
import { capabilityKey, type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type CheckoutSessionListFilters = Omit<CheckoutSessionListQuery, "cursor">;

export const checkoutSessionKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "checkout-sessions"],
  lists: (scope: MerchantModeScope): QueryKey => [...checkoutSessionKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: CheckoutSessionListQuery): QueryKey => [
    ...checkoutSessionKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [
    ...checkoutSessionKeys.all(scope),
    "infinite",
  ],
  infinite: (scope: MerchantModeScope, filters: CheckoutSessionListFilters): QueryKey => [
    ...checkoutSessionKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantModeScope, checkoutSessionId: string): QueryKey => [
    ...checkoutSessionKeys.all(scope),
    "detail",
    checkoutSessionId,
  ],
};

/**
 * Public checkout keys. The checkout token is a capability, so keys carry an
 * opaque per-page-load handle instead of the token itself.
 */
export const publicCheckoutKeys = {
  detail: (checkoutToken: string): QueryKey => ["public", "checkout", capabilityKey(checkoutToken)],
};
