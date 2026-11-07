import { type Static, Type } from "@sinclair/typebox";

export const IDEMPOTENCY_KEY_HEADER = "idempotency-key";
export const IdempotencyKeySchema = Type.String({
  pattern: "^[!-~]{1,255}$",
  description: "Idempotency-Key must be 1–255 printable ASCII characters without spaces",
});
// Headers remain extensible because HTTP clients supply their own transport headers.
export const IdempotencyHeadersSchema = Type.Object(
  {
    [IDEMPOTENCY_KEY_HEADER]: Type.Optional(IdempotencyKeySchema),
  },
  { additionalProperties: true },
);
export type IdempotencyHeaders = Static<typeof IdempotencyHeadersSchema>;
