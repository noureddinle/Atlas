import { z } from "zod";
import { SubscriptionResponseSchema } from "./responses.js";

/** Current authorized subscription status and billing schedule. */
export const SubscriptionSnapshotEventSchema = z.strictObject({
  type: z.literal("subscription.snapshot"),
  data: SubscriptionResponseSchema,
});

export type SubscriptionSnapshotEvent = z.infer<typeof SubscriptionSnapshotEventSchema>;

export const SubscriptionStreamErrorEventSchema = z.strictObject({
  type: z.literal("subscription.stream.error"),
  data: z.strictObject({
    code: z.enum(["access_denied", "stream_unavailable"]),
  }),
});

export type SubscriptionStreamErrorEvent = z.infer<typeof SubscriptionStreamErrorEventSchema>;

export const SubscriptionStreamEventSchema = z.discriminatedUnion("type", [
  SubscriptionSnapshotEventSchema,
  SubscriptionStreamErrorEventSchema,
]);

export type SubscriptionStreamEvent = z.infer<typeof SubscriptionStreamEventSchema>;
