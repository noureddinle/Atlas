import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import {
  WebhookDeliverySchema,
  WebhookEndpointSchema,
  WebhookSigningSecretSchema,
} from "./schemas.js";

export const WebhookEndpointResponseSchema = z.strictObject({ endpoint: WebhookEndpointSchema });
export type WebhookEndpointResponse = z.infer<typeof WebhookEndpointResponseSchema>;

export const WebhookEndpointListResponseSchema = pageSchema(WebhookEndpointSchema);
export type WebhookEndpointListResponse = z.infer<typeof WebhookEndpointListResponseSchema>;

export const CreateWebhookEndpointResponseSchema = z.strictObject({
  endpoint: WebhookEndpointSchema,
  signingSecret: WebhookSigningSecretSchema,
});
export type CreateWebhookEndpointResponse = z.infer<typeof CreateWebhookEndpointResponseSchema>;

export const RotateWebhookSecretResponseSchema = z.strictObject({
  signingSecret: WebhookSigningSecretSchema,
});
export type RotateWebhookSecretResponse = z.infer<typeof RotateWebhookSecretResponseSchema>;

export const WebhookDeliveryResponseSchema = z.strictObject({ delivery: WebhookDeliverySchema });
export type WebhookDeliveryResponse = z.infer<typeof WebhookDeliveryResponseSchema>;

export const WebhookDeliveryListResponseSchema = pageSchema(WebhookDeliverySchema);
export type WebhookDeliveryListResponse = z.infer<typeof WebhookDeliveryListResponseSchema>;
