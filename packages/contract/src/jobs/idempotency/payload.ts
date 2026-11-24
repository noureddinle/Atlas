import { z } from "zod";

export const PruneIdempotencyKeysPayloadSchema = z.strictObject({
  version: z.literal(1),
});

export type PruneIdempotencyKeysPayload = z.infer<typeof PruneIdempotencyKeysPayloadSchema>;
