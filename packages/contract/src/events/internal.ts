import { z } from "zod";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";

export const ResourceChangeKindSchema = z.enum([
  "assistant_job",
  "payment",
  "payout",
  "refund",
  "checkout_session",
]);

export type ResourceChangeKind = z.infer<typeof ResourceChangeKindSchema>;

/** Identifies the resource whose stored state should be refreshed. */
export const ResourceChangeTargetSchema = z.strictObject({
  resource: ResourceChangeKindSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  resourceId: UuidSchema,
});

export type ResourceChangeTarget = z.infer<typeof ResourceChangeTargetSchema>;

/** Internal wakeup signal. Consumers must authorize and reload state. */
export const ResourceChangeNotificationSchema = ResourceChangeTargetSchema.extend({
  version: z.literal(1),
});

export type ResourceChangeNotification = z.infer<typeof ResourceChangeNotificationSchema>;
