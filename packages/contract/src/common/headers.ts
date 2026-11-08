import { z } from "zod";

export const IDEMPOTENCY_KEY_HEADER = "idempotency-key";
export const IdempotencyKeySchema = z
  .string()
  .regex(/^[!-~]{1,255}$/)
  .describe("Idempotency-Key must be 1–255 printable ASCII characters without spaces");

// HTTP clients supply transport headers in addition to our application headers.
export const IdempotencyHeadersSchema = z.looseObject({
  [IDEMPOTENCY_KEY_HEADER]: IdempotencyKeySchema.optional(),
});
export type IdempotencyHeaders = z.infer<typeof IdempotencyHeadersSchema>;
