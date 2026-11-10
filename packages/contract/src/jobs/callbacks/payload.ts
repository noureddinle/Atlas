import { z } from "zod";

/** Callback snapshots and processing state remain in PostgreSQL. */
export const ProcessPaymentCallbacksPayloadSchema = z.strictObject({
  version: z.literal(1),
});

export type ProcessPaymentCallbacksPayload = z.infer<
  typeof ProcessPaymentCallbacksPayloadSchema
>;