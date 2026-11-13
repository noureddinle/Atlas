import type { QueryKey } from "@tanstack/react-query";
import type { PaymentLinkListQuery } from "../../api/payment-links.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type PaymentLinkListFilters = Omit<PaymentLinkListQuery, "cursor">;

export const paymentLinkKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "payment-links"],
  lists: (scope: MerchantModeScope): QueryKey => [...paymentLinkKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: PaymentLinkListQuery): QueryKey => [
    ...paymentLinkKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [
    ...paymentLinkKeys.all(scope),
    "infinite",
  ],
  infinite: (scope: MerchantModeScope, filters: PaymentLinkListFilters): QueryKey => [
    ...paymentLinkKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantModeScope, paymentLinkId: string): QueryKey => [
    ...paymentLinkKeys.all(scope),
    "detail",
    paymentLinkId,
  ],
};

/** Public, session-independent keys. The slug is a public identifier, not a credential. */
export const publicPaymentLinkKeys = {
  all: (): QueryKey => ["public", "payment-links"],
  detail: (slug: string): QueryKey => [...publicPaymentLinkKeys.all(), slug],
};
