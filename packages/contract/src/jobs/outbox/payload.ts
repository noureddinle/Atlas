import { z } from "zod";

export const PublishOutboxPayloadSchema = z.strictObject({
  version: z.literal(1),
});

export type PublishOutboxPayload = z.infer<typeof PublishOutboxPayloadSchema>;
