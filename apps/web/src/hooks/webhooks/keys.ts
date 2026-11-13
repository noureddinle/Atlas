import type { QueryKey } from "@tanstack/react-query";
import type { WebhookDeliveryListQuery, WebhookEndpointListQuery } from "../../api/webhooks.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type WebhookEndpointListFilters = Omit<WebhookEndpointListQuery, "cursor">;
export type WebhookDeliveryListFilters = Omit<WebhookDeliveryListQuery, "cursor">;

/**
 * Endpoint records and their deliveries share the endpoint root, so removing
 * an endpoint drops its deliveries too. Signing secrets are never cached.
 */
export const webhookKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "webhook-endpoints"],
  lists: (scope: MerchantModeScope): QueryKey => [...webhookKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: WebhookEndpointListQuery): QueryKey => [
    ...webhookKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [...webhookKeys.all(scope), "infinite"],
  infinite: (scope: MerchantModeScope, filters: WebhookEndpointListFilters): QueryKey => [
    ...webhookKeys.infiniteLists(scope),
    filters,
  ],
  endpoint: (scope: MerchantModeScope, endpointId: string): QueryKey => [
    ...webhookKeys.all(scope),
    "endpoint",
    endpointId,
  ],
  detail: (scope: MerchantModeScope, endpointId: string): QueryKey => [
    ...webhookKeys.endpoint(scope, endpointId),
    "detail",
  ],
  deliveries: (scope: MerchantModeScope, endpointId: string): QueryKey => [
    ...webhookKeys.endpoint(scope, endpointId),
    "deliveries",
  ],
  deliveryLists: (scope: MerchantModeScope, endpointId: string): QueryKey => [
    ...webhookKeys.deliveries(scope, endpointId),
    "list",
  ],
  deliveryList: (
    scope: MerchantModeScope,
    endpointId: string,
    query: WebhookDeliveryListQuery,
  ): QueryKey => [...webhookKeys.deliveryLists(scope, endpointId), query],
  deliveryInfiniteLists: (scope: MerchantModeScope, endpointId: string): QueryKey => [
    ...webhookKeys.deliveries(scope, endpointId),
    "infinite",
  ],
  deliveryInfinite: (
    scope: MerchantModeScope,
    endpointId: string,
    filters: WebhookDeliveryListFilters,
  ): QueryKey => [...webhookKeys.deliveryInfiniteLists(scope, endpointId), filters],
  delivery: (scope: MerchantModeScope, endpointId: string, deliveryId: string): QueryKey => [
    ...webhookKeys.deliveries(scope, endpointId),
    "detail",
    deliveryId,
  ],
};
