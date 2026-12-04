import { z } from "zod";

export const PublishOutboxPayloadSchema = z.strictObject({
  version: z.literal(1),
});

export type PublishOutboxPayload = z.infer<typeof PublishOutboxPayloadSchema>;

export const RelayOutboxPayloadSchema = z.strictObject({
  version: z.literal(1),
});

export type RelayOutboxPayload = z.infer<typeof RelayOutboxPayloadSchema>;
