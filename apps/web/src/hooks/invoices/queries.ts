import { queryOptions } from "@tanstack/react-query";
import {
  getInvoice,
  getInvoiceBalance,
  type InvoiceListQuery,
  type InvoicePaymentListQuery,
  listInvoiceItems,
  listInvoicePayments,
  listInvoices,
} from "../../api/invoices.js";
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
import { type InvoiceListFilters, type InvoicePaymentFilters, invoiceKeys } from "./keys.js";

export function invoiceListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: InvoiceListQuery = {},
) {
  return queryOptions({
    queryKey: invoiceKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listInvoices(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.records,
    placeholderData: keepPreviousWithin(invoiceKeys.lists(scope)),
  });
}

export function invoiceInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: InvoiceListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: invoiceKeys.infinite(scope, filters),
    placeholderScope: invoiceKeys.infiniteLists(scope),
    staleTime: freshness.records.staleTime,
    fetchPage: (cursor, signal) =>
      listInvoices(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        {
          signal,
        },
      ),
  });
}

export function invoiceOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  invoiceId: string,
) {
  return queryOptions({
    queryKey: invoiceKeys.detail(scope, invoiceId),
    queryFn: ({ signal }) =>
      getInvoice(context.client, credentialFor(context, scope), scope, invoiceId, { signal }),
    ...freshness.records,
  });
}

export function invoiceItemsOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  invoiceId: string,
) {
  return queryOptions({
    queryKey: invoiceKeys.items(scope, invoiceId),
    queryFn: ({ signal }) =>
      listInvoiceItems(context.client, credentialFor(context, scope), scope, invoiceId, { signal }),
    ...freshness.records,
  });
}

export function invoiceBalanceOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  invoiceId: string,
) {
  return queryOptions({
    queryKey: invoiceKeys.balance(scope, invoiceId),
    queryFn: ({ signal }) =>
      getInvoiceBalance(context.client, credentialFor(context, scope), scope, invoiceId, {
        signal,
      }),
    ...freshness.financial,
  });
}

export function invoicePaymentListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  invoiceId: string,
  query: InvoicePaymentListQuery = {},
) {
  return queryOptions({
    queryKey: invoiceKeys.payments(scope, invoiceId, query),
    queryFn: ({ signal }) =>
      listInvoicePayments(context.client, credentialFor(context, scope), scope, invoiceId, query, {
        signal,
      }),
    ...freshness.financial,
    placeholderData: keepPreviousWithin(invoiceKeys.paymentLists(scope, invoiceId)),
  });
}

export function invoicePaymentInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  invoiceId: string,
  filters: InvoicePaymentFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: invoiceKeys.paymentsInfinite(scope, invoiceId, filters),
    placeholderScope: invoiceKeys.paymentInfiniteLists(scope, invoiceId),
    staleTime: freshness.financial.staleTime,
    fetchPage: (cursor, signal) =>
      listInvoicePayments(
        context.client,
        credentialFor(context, scope),
        scope,
        invoiceId,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function useInvoices(
  target: MerchantModeTarget | null | undefined,
  query: InvoiceListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => invoiceListOptions(context, s, query), ["invoices", "list"]);
}

export function useInfiniteInvoices(
  target: MerchantModeTarget | null | undefined,
  filters: InvoiceListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => invoiceInfiniteOptions(context, s, filters), [
    "invoices",
    "infinite",
  ]);
}

export function useInvoice(
  target: MerchantModeTarget | null | undefined,
  invoiceId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && invoiceId ? { scope, invoiceId } : null,
    (args) => invoiceOptions(context, args.scope, args.invoiceId),
    ["invoices", "detail"],
  );
}

export function useInvoiceItems(
  target: MerchantModeTarget | null | undefined,
  invoiceId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && invoiceId ? { scope, invoiceId } : null,
    (args) => invoiceItemsOptions(context, args.scope, args.invoiceId),
    ["invoices", "items"],
  );
}

export function useInvoiceBalance(
  target: MerchantModeTarget | null | undefined,
  invoiceId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && invoiceId ? { scope, invoiceId } : null,
    (args) => invoiceBalanceOptions(context, args.scope, args.invoiceId),
    ["invoices", "balance"],
  );
}

export function useInvoicePayments(
  target: MerchantModeTarget | null | undefined,
  invoiceId: string | null | undefined,
  query: InvoicePaymentListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && invoiceId ? { scope, invoiceId } : null,
    (args) => invoicePaymentListOptions(context, args.scope, args.invoiceId, query),
    ["invoices", "payments", "list"],
  );
}

export function useInfiniteInvoicePayments(
  target: MerchantModeTarget | null | undefined,
  invoiceId: string | null | undefined,
  filters: InvoicePaymentFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(
    scope && invoiceId ? { scope, invoiceId } : null,
    (args) => invoicePaymentInfiniteOptions(context, args.scope, args.invoiceId, filters),
    ["invoices", "payments", "infinite"],
  );
}
