import { z } from "zod";

/** Periodic wake-up; billing schedules remain authoritative in PostgreSQL. */
export const ProcessSubscriptionsPayloadSchema = z.strictObject({
  version: z.literal(1),
});

export type ProcessSubscriptionsPayload = z.infer<typeof ProcessSubscriptionsPayloadSchema>;
