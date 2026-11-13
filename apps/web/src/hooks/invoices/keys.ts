import type { QueryKey } from "@tanstack/react-query";
import type { InvoiceListQuery, InvoicePaymentListQuery } from "../../api/invoices.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type InvoiceListFilters = Omit<InvoiceListQuery, "cursor">;
export type InvoicePaymentFilters = Omit<InvoicePaymentListQuery, "cursor">;

/** An invoice's detail key is also the root of its items, balance and payments. */
export const invoiceKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "invoices"],
  lists: (scope: MerchantModeScope): QueryKey => [...invoiceKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: InvoiceListQuery): QueryKey => [
    ...invoiceKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [...invoiceKeys.all(scope), "infinite"],
  infinite: (scope: MerchantModeScope, filters: InvoiceListFilters): QueryKey => [
    ...invoiceKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantModeScope, invoiceId: string): QueryKey => [
    ...invoiceKeys.all(scope),
    "detail",
    invoiceId,
  ],
  items: (scope: MerchantModeScope, invoiceId: string): QueryKey => [
    ...invoiceKeys.detail(scope, invoiceId),
    "items",
  ],
  balance: (scope: MerchantModeScope, invoiceId: string): QueryKey => [
    ...invoiceKeys.detail(scope, invoiceId),
    "balance",
  ],
  paymentLists: (scope: MerchantModeScope, invoiceId: string): QueryKey => [
    ...invoiceKeys.detail(scope, invoiceId),
    "payments",
    "list",
  ],
  payments: (
    scope: MerchantModeScope,
    invoiceId: string,
    query: InvoicePaymentListQuery,
  ): QueryKey => [...invoiceKeys.paymentLists(scope, invoiceId), query],
  paymentInfiniteLists: (scope: MerchantModeScope, invoiceId: string): QueryKey => [
    ...invoiceKeys.detail(scope, invoiceId),
    "payments",
    "infinite",
  ],
  paymentsInfinite: (
    scope: MerchantModeScope,
    invoiceId: string,
    filters: InvoicePaymentFilters,
  ): QueryKey => [...invoiceKeys.paymentInfiniteLists(scope, invoiceId), filters],
};
