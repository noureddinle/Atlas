import type { QueryKey } from "@tanstack/react-query";
import type { PaymentEventListQuery, PaymentListQuery } from "../../api/payments.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type PaymentListFilters = Omit<PaymentListQuery, "cursor">;
export type PaymentEventListFilters = Omit<PaymentEventListQuery, "cursor">;

export const paymentKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "payments"],
  lists: (scope: MerchantModeScope): QueryKey => [...paymentKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: PaymentListQuery): QueryKey => [
    ...paymentKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [...paymentKeys.all(scope), "infinite"],
  infinite: (scope: MerchantModeScope, filters: PaymentListFilters): QueryKey => [
    ...paymentKeys.infiniteLists(scope),
    filters,
  ],
  /** Detail root; the payment's events live beneath it. */
  detail: (scope: MerchantModeScope, paymentId: string): QueryKey => [
    ...paymentKeys.all(scope),
    "detail",
    paymentId,
  ],
  eventLists: (scope: MerchantModeScope, paymentId: string): QueryKey => [
    ...paymentKeys.detail(scope, paymentId),
    "events",
    "list",
  ],
  events: (scope: MerchantModeScope, paymentId: string, query: PaymentEventListQuery): QueryKey => [
    ...paymentKeys.eventLists(scope, paymentId),
    query,
  ],
  eventInfiniteLists: (scope: MerchantModeScope, paymentId: string): QueryKey => [
    ...paymentKeys.detail(scope, paymentId),
    "events",
    "infinite",
  ],
  eventsInfinite: (
    scope: MerchantModeScope,
    paymentId: string,
    filters: PaymentEventListFilters,
  ): QueryKey => [...paymentKeys.eventInfiniteLists(scope, paymentId), filters],
};
