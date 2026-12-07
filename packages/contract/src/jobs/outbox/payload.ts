import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";

export const PublishOutboxPayloadSchema = z.strictObject({
  version: z.literal(1),
});

export type PublishOutboxPayload = z.infer<typeof PublishOutboxPayloadSchema>;

export const RelayOutboxPayloadSchema = z.strictObject({
  version: z.literal(1),
  afterEventId: UuidSchema.optional(),
});

export type RelayOutboxPayload = z.infer<typeof RelayOutboxPayloadSchema>;
