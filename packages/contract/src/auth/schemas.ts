import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";

export const PasswordSchema = z
  .string()
  .min(8)
  .max(1024)
  .refine((value) => value.length <= 1024, "Password exceeds the hashing input limit");
export type Password = z.infer<typeof PasswordSchema>;

export const ExistingPasswordSchema = z
  .string()
  .min(1)
  .max(1024)
  .refine((value) => value.length <= 1024, "Password exceeds the hashing input limit");
export type ExistingPassword = z.infer<typeof ExistingPasswordSchema>;

export const SecretTokenSchema = z
  .string()
  .min(32)
  .max(256)
  .regex(/^[A-Za-z0-9_-]+$/);
export type SecretToken = z.infer<typeof SecretTokenSchema>;

export const SessionSchema = z.strictObject({
  id: UuidSchema,
  createdAt: TimestampSchema,
  expiresAt: TimestampSchema,
  idleExpiresAt: TimestampSchema,
  lastSeenAt: TimestampSchema,
});
export type Session = z.infer<typeof SessionSchema>;

export const MfaProofSchema = z.discriminatedUnion("method", [
  z.strictObject({
    method: z.literal("totp"),
    code: z
      .string()
      .length(6)
      .regex(/^[0-9]{6}$/),
  }),
  z.strictObject({
    method: z.literal("recovery_code"),
    code: z
      .string()
      .min(16)
      .max(128)
      .regex(/^[A-Za-z0-9-]+$/),
  }),
]);
export type MfaProof = z.infer<typeof MfaProofSchema>;
