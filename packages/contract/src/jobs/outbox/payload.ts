import { z } from "zod";

/** A wake-up signal; pending events remain authoritative in PostgreSQL. */
export const PublishOutboxPayloadSchema = z.strictObject({
  version: z.literal(1),
});

export type PublishOutboxPayload = z.infer<typeof PublishOutboxPayloadSchema>;
