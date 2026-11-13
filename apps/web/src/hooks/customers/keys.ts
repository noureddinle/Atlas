import type { QueryKey } from "@tanstack/react-query";
import type { CustomerListQuery, CustomerPaymentListQuery } from "../../api/customers.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type CustomerListFilters = Omit<CustomerListQuery, "cursor">;
export type CustomerPaymentFilters = Omit<CustomerPaymentListQuery, "cursor">;

/** A customer's detail key is also the root of its payment collections. */
export const customerKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "customers"],
  lists: (scope: MerchantModeScope): QueryKey => [...customerKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: CustomerListQuery): QueryKey => [
    ...customerKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [...customerKeys.all(scope), "infinite"],
  infinite: (scope: MerchantModeScope, filters: CustomerListFilters): QueryKey => [
    ...customerKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantModeScope, customerId: string): QueryKey => [
    ...customerKeys.all(scope),
    "detail",
    customerId,
  ],
  paymentLists: (scope: MerchantModeScope, customerId: string): QueryKey => [
    ...customerKeys.detail(scope, customerId),
    "payments",
    "list",
  ],
  payments: (
    scope: MerchantModeScope,
    customerId: string,
    query: CustomerPaymentListQuery,
  ): QueryKey => [...customerKeys.paymentLists(scope, customerId), query],
  paymentInfiniteLists: (scope: MerchantModeScope, customerId: string): QueryKey => [
    ...customerKeys.detail(scope, customerId),
    "payments",
    "infinite",
  ],
  paymentsInfinite: (
    scope: MerchantModeScope,
    customerId: string,
    filters: CustomerPaymentFilters,
  ): QueryKey => [...customerKeys.paymentInfiniteLists(scope, customerId), filters],
};
