import { queryOptions } from "@tanstack/react-query";
import {
  getPayment,
  listPaymentEvents,
  listPayments,
  type PaymentEventListQuery,
  type PaymentListQuery,
} from "../../api/payments.js";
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
import { type PaymentEventListFilters, type PaymentListFilters, paymentKeys } from "./keys.js";

export function paymentListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: PaymentListQuery = {},
) {
  return queryOptions({
    queryKey: paymentKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listPayments(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.financial,
    placeholderData: keepPreviousWithin(paymentKeys.lists(scope)),
  });
}

export function paymentInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: PaymentListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: paymentKeys.infinite(scope, filters),
    placeholderScope: paymentKeys.infiniteLists(scope),
    staleTime: freshness.financial.staleTime,
    fetchPage: (cursor, signal) =>
      listPayments(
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

export function paymentOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  paymentId: string,
) {
  return queryOptions({
    queryKey: paymentKeys.detail(scope, paymentId),
    queryFn: ({ signal }) =>
      getPayment(context.client, credentialFor(context, scope), scope, paymentId, { signal }),
    ...freshness.financial,
  });
}

export function paymentEventListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  paymentId: string,
  query: PaymentEventListQuery = {},
) {
  return queryOptions({
    queryKey: paymentKeys.events(scope, paymentId, query),
    queryFn: ({ signal }) =>
      listPaymentEvents(context.client, credentialFor(context, scope), scope, paymentId, query, {
        signal,
      }),
    ...freshness.financial,
    placeholderData: keepPreviousWithin(paymentKeys.eventLists(scope, paymentId)),
  });
}

export function paymentEventInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  paymentId: string,
  filters: PaymentEventListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: paymentKeys.eventsInfinite(scope, paymentId, filters),
    placeholderScope: paymentKeys.eventInfiniteLists(scope, paymentId),
    staleTime: freshness.financial.staleTime,
    fetchPage: (cursor, signal) =>
      listPaymentEvents(
        context.client,
        credentialFor(context, scope),
        scope,
        paymentId,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function usePayments(
  target: MerchantModeTarget | null | undefined,
  query: PaymentListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => paymentListOptions(context, s, query), ["payments", "list"]);
}

export function useInfinitePayments(
  target: MerchantModeTarget | null | undefined,
  filters: PaymentListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => paymentInfiniteOptions(context, s, filters), [
    "payments",
    "infinite",
  ]);
}

export function usePayment(
  target: MerchantModeTarget | null | undefined,
  paymentId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && paymentId ? { scope, paymentId } : null,
    (args) => paymentOptions(context, args.scope, args.paymentId),
    ["payments", "detail"],
  );
}

export function usePaymentEvents(
  target: MerchantModeTarget | null | undefined,
  paymentId: string | null | undefined,
  query: PaymentEventListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && paymentId ? { scope, paymentId } : null,
    (args) => paymentEventListOptions(context, args.scope, args.paymentId, query),
    ["payments", "events", "list"],
  );
}

export function useInfinitePaymentEvents(
  target: MerchantModeTarget | null | undefined,
  paymentId: string | null | undefined,
  filters: PaymentEventListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(
    scope && paymentId ? { scope, paymentId } : null,
    (args) => paymentEventInfiniteOptions(context, args.scope, args.paymentId, filters),
    ["payments", "events", "infinite"],
  );
}
