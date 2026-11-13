import { queryOptions } from "@tanstack/react-query";
import {
  type CustomerListQuery,
  type CustomerPaymentListQuery,
  getCustomer,
  listCustomerPayments,
  listCustomers,
} from "../../api/customers.js";
import {
  cursorInfiniteOptions,
  useScopedInfiniteQuery,
  useScopedQuery,
  withCursor,
} from "../../lib/queries.js";
import { freshness } from "../../lib/query-client.js";
import {
  keepPreviousWithin,
  type MerchantModeScope,
  type MerchantModeTarget,
} from "../../lib/scope.js";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useMerchantModeScope,
} from "../../lib/session-provider.js";
import { type CustomerListFilters, type CustomerPaymentFilters, customerKeys } from "./keys.js";

export function customerListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: CustomerListQuery = {},
) {
  return queryOptions({
    queryKey: customerKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listCustomers(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.records,
    placeholderData: keepPreviousWithin(customerKeys.lists(scope)),
  });
}

export function customerInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: CustomerListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: customerKeys.infinite(scope, filters),
    placeholderScope: customerKeys.infiniteLists(scope),
    staleTime: freshness.records.staleTime,
    fetchPage: (cursor, signal) =>
      listCustomers(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function customerOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  customerId: string,
) {
  return queryOptions({
    queryKey: customerKeys.detail(scope, customerId),
    queryFn: ({ signal }) =>
      getCustomer(context.client, credentialFor(context, scope), scope, customerId, { signal }),
    ...freshness.records,
  });
}

export function customerPaymentListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  customerId: string,
  query: CustomerPaymentListQuery = {},
) {
  return queryOptions({
    queryKey: customerKeys.payments(scope, customerId, query),
    queryFn: ({ signal }) =>
      listCustomerPayments(
        context.client,
        credentialFor(context, scope),
        scope,
        customerId,
        query,
        {
          signal,
        },
      ),
    ...freshness.financial,
    placeholderData: keepPreviousWithin(customerKeys.paymentLists(scope, customerId)),
  });
}

export function customerPaymentInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  customerId: string,
  filters: CustomerPaymentFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: customerKeys.paymentsInfinite(scope, customerId, filters),
    placeholderScope: customerKeys.paymentInfiniteLists(scope, customerId),
    staleTime: freshness.financial.staleTime,
    fetchPage: (cursor, signal) =>
      listCustomerPayments(
        context.client,
        credentialFor(context, scope),
        scope,
        customerId,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function useCustomers(
  target: MerchantModeTarget | null | undefined,
  query: CustomerListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => customerListOptions(context, s, query), [
    "customers",
    "list",
  ]);
}

export function useInfiniteCustomers(
  target: MerchantModeTarget | null | undefined,
  filters: CustomerListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => customerInfiniteOptions(context, s, filters), [
    "customers",
    "infinite",
  ]);
}

export function useCustomer(
  target: MerchantModeTarget | null | undefined,
  customerId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && customerId ? { scope, customerId } : null,
    (args) => customerOptions(context, args.scope, args.customerId),
    ["customers", "detail"],
  );
}

export function useCustomerPayments(
  target: MerchantModeTarget | null | undefined,
  customerId: string | null | undefined,
  query: CustomerPaymentListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && customerId ? { scope, customerId } : null,
    (args) => customerPaymentListOptions(context, args.scope, args.customerId, query),
    ["customers", "payments", "list"],
  );
}

export function useInfiniteCustomerPayments(
  target: MerchantModeTarget | null | undefined,
  customerId: string | null | undefined,
  filters: CustomerPaymentFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(
    scope && customerId ? { scope, customerId } : null,
    (args) => customerPaymentInfiniteOptions(context, args.scope, args.customerId, filters),
    ["customers", "payments", "infinite"],
  );
}
