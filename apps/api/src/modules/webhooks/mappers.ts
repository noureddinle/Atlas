import {
  type WebhookDelivery as WebhookDeliveryDto,
  WebhookDeliverySchema,
  type WebhookEndpoint as WebhookEndpointDto,
  WebhookEndpointSchema,
} from "@software/contract";
import type { WebhookDelivery, WebhookEndpoint } from "@software/db";

export function toWebhookEndpointDto(endpoint: WebhookEndpoint): WebhookEndpointDto {
  return WebhookEndpointSchema.parse({
    id: endpoint.id,
    merchantId: endpoint.merchant_id,
    mode: endpoint.mode,
    url: endpoint.url,
    eventTypes: endpoint.event_types,
    active: endpoint.active,
    createdAt: endpoint.created_at.toISOString(),
  });
}
export function toWebhookDeliveryDto(delivery: WebhookDelivery): WebhookDeliveryDto {
  return WebhookDeliverySchema.parse({
    id: delivery.id.toString(),
    endpointId: delivery.endpoint_id,
    eventId: delivery.event_id,
    status: delivery.status,
    attempt: delivery.attempt,
    responseCode: delivery.response_code,
    responseMs: delivery.response_ms,
    nextRetryAt: delivery.next_retry_at?.toISOString() ?? null,
    createdAt: delivery.created_at.toISOString(),
  });
}
