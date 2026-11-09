import {
  type DatabaseClient,
  findWebhookDeliveryById,
  findWebhookEndpointById,
  type WebhookDelivery,
  type WebhookEndpoint,
  type WebhookEndpointTarget,
} from "@software/db";
import { AppError } from "@software/shared";

export async function loadWebhookEndpoint(
  db: DatabaseClient,
  target: WebhookEndpointTarget,
): Promise<WebhookEndpoint> {
  const endpoint = await findWebhookEndpointById(db, target);
  if (!endpoint) throw new AppError("not_found", "Webhook endpoint not found.");
  return endpoint;
}
export async function loadWebhookDelivery(
  db: DatabaseClient,
  target: WebhookEndpointTarget,
  deliveryId: bigint,
): Promise<WebhookDelivery> {
  const delivery = await findWebhookDeliveryById(db, {
    merchant_id: target.merchant_id,
    mode: target.mode,
    delivery_id: deliveryId,
  });
  if (!delivery || delivery.endpoint_id !== target.endpoint_id)
    throw new AppError("not_found", "Webhook delivery not found.");
  return delivery;
}
