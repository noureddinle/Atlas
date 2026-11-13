import { queryOptions } from "@tanstack/react-query";
import {
  getPaymentLink,
  getPublicPaymentLink,
  listPaymentLinks,
  type PaymentLinkListQuery,
} from "../../api/payment-links.js";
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
import { type PaymentLinkListFilters, paymentLinkKeys, publicPaymentLinkKeys } from "./keys.js";

export function paymentLinkListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: PaymentLinkListQuery = {},
) {
  return queryOptions({
    queryKey: paymentLinkKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listPaymentLinks(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.records,
    placeholderData: keepPreviousWithin(paymentLinkKeys.lists(scope)),
  });
}

export function paymentLinkInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: PaymentLinkListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: paymentLinkKeys.infinite(scope, filters),
    placeholderScope: paymentLinkKeys.infiniteLists(scope),
    staleTime: freshness.records.staleTime,
    fetchPage: (cursor, signal) =>
      listPaymentLinks(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function paymentLinkOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  paymentLinkId: string,
) {
  return queryOptions({
    queryKey: paymentLinkKeys.detail(scope, paymentLinkId),
    queryFn: ({ signal }) =>
      getPaymentLink(context.client, credentialFor(context, scope), scope, paymentLinkId, {
        signal,
      }),
    ...freshness.records,
  });
}

/** Public link state can change at any moment (expiry, deactivation), so it is always revalidated. */
export function publicPaymentLinkOptions(context: ApiContextValue, slug: string) {
  return queryOptions({
    queryKey: publicPaymentLinkKeys.detail(slug),
    queryFn: ({ signal }) => getPublicPaymentLink(context.client, slug, { signal }),
    staleTime: 0,
  });
}

export function usePaymentLinks(
  target: MerchantModeTarget | null | undefined,
  query: PaymentLinkListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => paymentLinkListOptions(context, s, query), [
    "payment-links",
    "list",
  ]);
}

export function useInfinitePaymentLinks(
  target: MerchantModeTarget | null | undefined,
  filters: PaymentLinkListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => paymentLinkInfiniteOptions(context, s, filters), [
    "payment-links",
    "infinite",
  ]);
}

export function usePaymentLink(
  target: MerchantModeTarget | null | undefined,
  paymentLinkId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && paymentLinkId ? { scope, paymentLinkId } : null,
    (args) => paymentLinkOptions(context, args.scope, args.paymentLinkId),
    ["payment-links", "detail"],
  );
}

/** Public payment page read; needs no session. */
export function usePublicPaymentLink(slug: string | null | undefined) {
  const context = useApiContext();
  return useScopedQuery(
    slug ? { slug } : null,
    (args) => publicPaymentLinkOptions(context, args.slug),
    ["public", "payment-links"],
  );
}
