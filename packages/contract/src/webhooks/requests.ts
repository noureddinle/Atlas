import { z } from "zod";
import { SequenceIdSchema, UuidSchema } from "../common/identifiers.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { HttpsUrlSchema } from "../common/text.js";
import { WebhookSubscriptionSchema } from "./schemas.js";

export const WebhookEndpointParamsSchema = MerchantModeParamsSchema.extend({
  endpointId: UuidSchema,
});
export type WebhookEndpointParams = z.infer<typeof WebhookEndpointParamsSchema>;

export const WebhookDeliveryParamsSchema = WebhookEndpointParamsSchema.extend({
  deliveryId: SequenceIdSchema,
});
export type WebhookDeliveryParams = z.infer<typeof WebhookDeliveryParamsSchema>;

export const CreateWebhookEndpointBodySchema = z.strictObject({
  url: HttpsUrlSchema,
  eventTypes: WebhookSubscriptionSchema,
});
export type CreateWebhookEndpointBody = z.infer<typeof CreateWebhookEndpointBodySchema>;

export const UpdateWebhookEndpointBodySchema = z
  .strictObject({
    url: HttpsUrlSchema.optional(),
    eventTypes: WebhookSubscriptionSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one webhook endpoint field");
export type UpdateWebhookEndpointBody = z.infer<typeof UpdateWebhookEndpointBodySchema>;

export const ListWebhookEndpointsQuerySchema = PaginationQuerySchema.extend({
  includeInactive: z.enum(["true", "false"]).optional(),
});
export type ListWebhookEndpointsQuery = z.infer<typeof ListWebhookEndpointsQuerySchema>;
