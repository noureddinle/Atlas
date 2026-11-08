import { MAX_WEBHOOK_EVENT_SUBSCRIPTIONS } from "@software/shared/events";
import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { SequenceIdSchema, UuidSchema } from "../common/identifiers.js";
import { HttpsUrlSchema } from "../common/text.js";
import { EventTypeSchema } from "../events/schemas.js";

export const WebhookSubscriptionSchema = z.union([
  z.tuple([z.literal("*")]),
  z
    .array(EventTypeSchema)
    .min(1)
    .max(MAX_WEBHOOK_EVENT_SUBSCRIPTIONS)
    .refine(
      (values) => new Set(values).size === values.length,
      "Duplicate event subscriptions are not allowed",
    ),
]);
export type WebhookSubscription = z.infer<typeof WebhookSubscriptionSchema>;

export const WebhookEndpointSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  url: HttpsUrlSchema,
  eventTypes: WebhookSubscriptionSchema,
  active: z.boolean(),
  createdAt: TimestampSchema,
});
export type WebhookEndpoint = z.infer<typeof WebhookEndpointSchema>;

export const WebhookDeliveryStatusSchema = z.enum(["pending", "succeeded", "failed", "gave_up"]);
export type WebhookDeliveryStatus = z.infer<typeof WebhookDeliveryStatusSchema>;

export const WebhookDeliverySchema = z.strictObject({
  id: SequenceIdSchema,
  endpointId: UuidSchema,
  eventId: UuidSchema,
  status: WebhookDeliveryStatusSchema,
  attempt: z.number().int().nonnegative(),
  responseCode: z.number().int().min(100).max(599).nullable(),
  responseMs: z.number().int().nonnegative().nullable(),
  nextRetryAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
});
export type WebhookDelivery = z.infer<typeof WebhookDeliverySchema>;

export const WebhookSigningSecretSchema = z
  .string()
  .min(32)
  .max(256)
  .regex(/^whsec_[A-Za-z0-9_-]+$/);
export type WebhookSigningSecret = z.infer<typeof WebhookSigningSecretSchema>;
