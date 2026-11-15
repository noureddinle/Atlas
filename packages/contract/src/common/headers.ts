import { z } from "zod";
import { UuidSchema } from "./identifiers.js";

export const CSRF_TOKEN_HEADER = "x-csrf-token";
export const SESSION_ID_HEADER = "x-session-id";
export const CsrfTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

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

export const AuthorizationHeadersSchema = z
  .looseObject({
    authorization: z
      .string()
      .min(8)
      .max(4096)
      .regex(/^Bearer [A-Za-z0-9._~-]+$/)
      .optional(),
    cookie: z.string().min(1).max(8192).optional(),
    [SESSION_ID_HEADER]: UuidSchema.optional(),
    [CSRF_TOKEN_HEADER]: CsrfTokenSchema.optional(),
  })
  .refine((value) => value.authorization !== undefined || value.cookie !== undefined, {
    message: "A session cookie or Bearer credential is required",
    path: ["authorization"],
  });
export type AuthorizationHeaders = z.infer<typeof AuthorizationHeadersSchema>;

export const AuthenticatedMutationHeadersSchema = AuthorizationHeadersSchema.safeExtend({
  [IDEMPOTENCY_KEY_HEADER]: IdempotencyKeySchema,
});
export type AuthenticatedMutationHeaders = z.infer<typeof AuthenticatedMutationHeadersSchema>;

export const PublicMutationHeadersSchema = z.looseObject({
  [IDEMPOTENCY_KEY_HEADER]: IdempotencyKeySchema,
});
export type PublicMutationHeaders = z.infer<typeof PublicMutationHeadersSchema>;
