import { queryOptions } from "@tanstack/react-query";
import {
  getWebhookDelivery,
  getWebhookEndpoint,
  listWebhookDeliveries,
  listWebhookEndpoints,
  type WebhookDeliveryListQuery,
  type WebhookEndpointListQuery,
} from "../../api/webhooks.js";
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
import {
  type WebhookDeliveryListFilters,
  type WebhookEndpointListFilters,
  webhookKeys,
} from "./keys.js";

export function webhookEndpointListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: WebhookEndpointListQuery = {},
) {
  return queryOptions({
    queryKey: webhookKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listWebhookEndpoints(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.configuration,
    placeholderData: keepPreviousWithin(webhookKeys.lists(scope)),
  });
}

export function webhookEndpointInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: WebhookEndpointListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: webhookKeys.infinite(scope, filters),
    placeholderScope: webhookKeys.infiniteLists(scope),
    staleTime: freshness.configuration.staleTime,
    fetchPage: (cursor, signal) =>
      listWebhookEndpoints(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function webhookEndpointOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  endpointId: string,
) {
  return queryOptions({
    queryKey: webhookKeys.detail(scope, endpointId),
    queryFn: ({ signal }) =>
      getWebhookEndpoint(context.client, credentialFor(context, scope), scope, endpointId, {
        signal,
      }),
    ...freshness.configuration,
  });
}

export function webhookDeliveryListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  endpointId: string,
  query: WebhookDeliveryListQuery = {},
) {
  return queryOptions({
    queryKey: webhookKeys.deliveryList(scope, endpointId, query),
    queryFn: ({ signal }) =>
      listWebhookDeliveries(
        context.client,
        credentialFor(context, scope),
        scope,
        endpointId,
        query,
        {
          signal,
        },
      ),
    ...freshness.records,
    placeholderData: keepPreviousWithin(webhookKeys.deliveryLists(scope, endpointId)),
  });
}

export function webhookDeliveryInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  endpointId: string,
  filters: WebhookDeliveryListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: webhookKeys.deliveryInfinite(scope, endpointId, filters),
    placeholderScope: webhookKeys.deliveryInfiniteLists(scope, endpointId),
    staleTime: freshness.records.staleTime,
    fetchPage: (cursor, signal) =>
      listWebhookDeliveries(
        context.client,
        credentialFor(context, scope),
        scope,
        endpointId,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function webhookDeliveryOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  endpointId: string,
  deliveryId: string,
) {
  return queryOptions({
    queryKey: webhookKeys.delivery(scope, endpointId, deliveryId),
    queryFn: ({ signal }) =>
      getWebhookDelivery(
        context.client,
        credentialFor(context, scope),
        scope,
        endpointId,
        deliveryId,
        { signal },
      ),
    ...freshness.records,
  });
}

export function useWebhookEndpoints(
  target: MerchantModeTarget | null | undefined,
  query: WebhookEndpointListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => webhookEndpointListOptions(context, s, query), [
    "webhook-endpoints",
    "list",
  ]);
}

export function useInfiniteWebhookEndpoints(
  target: MerchantModeTarget | null | undefined,
  filters: WebhookEndpointListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => webhookEndpointInfiniteOptions(context, s, filters), [
    "webhook-endpoints",
    "infinite",
  ]);
}

export function useWebhookEndpoint(
  target: MerchantModeTarget | null | undefined,
  endpointId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && endpointId ? { scope, endpointId } : null,
    (args) => webhookEndpointOptions(context, args.scope, args.endpointId),
    ["webhook-endpoints", "detail"],
  );
}

export function useWebhookDeliveries(
  target: MerchantModeTarget | null | undefined,
  endpointId: string | null | undefined,
  query: WebhookDeliveryListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && endpointId ? { scope, endpointId } : null,
    (args) => webhookDeliveryListOptions(context, args.scope, args.endpointId, query),
    ["webhook-deliveries", "list"],
  );
}

export function useInfiniteWebhookDeliveries(
  target: MerchantModeTarget | null | undefined,
  endpointId: string | null | undefined,
  filters: WebhookDeliveryListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(
    scope && endpointId ? { scope, endpointId } : null,
    (args) => webhookDeliveryInfiniteOptions(context, args.scope, args.endpointId, filters),
    ["webhook-deliveries", "infinite"],
  );
}

export function useWebhookDelivery(
  target: MerchantModeTarget | null | undefined,
  endpointId: string | null | undefined,
  deliveryId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && endpointId && deliveryId ? { scope, endpointId, deliveryId } : null,
    (args) => webhookDeliveryOptions(context, args.scope, args.endpointId, args.deliveryId),
    ["webhook-deliveries", "detail"],
  );
}
