import { z } from "zod";

/** Due deliveries and retry state remain authoritative in PostgreSQL. */
export const DeliverWebhooksPayloadSchema = z.strictObject({
  version: z.literal(1),
});

export type DeliverWebhooksPayload = z.infer<
  typeof DeliverWebhooksPayloadSchema
>;