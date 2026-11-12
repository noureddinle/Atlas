import { z } from "zod";

/** Periodic wake-up; checkout expiry and payment state are read from PostgreSQL. */
export const ExpireCheckoutSessionsPayloadSchema = z.strictObject({
  version: z.literal(1),
});

export type ExpireCheckoutSessionsPayload = z.infer<typeof ExpireCheckoutSessionsPayloadSchema>;
