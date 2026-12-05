import { createWebhookDeliveryProcessor } from "./processing.js";
export type WebhookDeliveryServiceOptions = Parameters<typeof createWebhookDeliveryProcessor>[0];

export function createWebhookDeliveryService(options: WebhookDeliveryServiceOptions) {
  return createWebhookDeliveryProcessor(options);
}

export type WebhookDeliveryService = ReturnType<typeof createWebhookDeliveryService>;
