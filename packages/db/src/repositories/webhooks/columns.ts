import type { Database } from "../../client/types.js";

// No secret in the default projection. The delivery worker receives the
// encrypted secret through `claimDueWebhookDeliveries` only.
export const webhookEndpointColumns = [
  "id",
  "merchant_id",
  "mode",
  "url",
  "event_types",
  "active",
  "created_at",
] as const satisfies readonly (keyof Database["webhook_endpoints"])[];

export const webhookDeliveryColumns = [
  "id",
  "endpoint_id",
  "event_id",
  "status",
  "attempt",
  "next_retry_at",
  "response_code",
  "response_ms",
  "last_error",
  "created_at",
] as const satisfies readonly (keyof Database["webhook_deliveries"])[];

export const qualifiedWebhookDeliveryColumns = webhookDeliveryColumns.map(
  (column) => `webhook_deliveries.${column}` as const,
);
