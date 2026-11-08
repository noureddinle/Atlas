import { z } from "zod";
import { UserSchema } from "../users/schemas.js";
import { SecretTokenSchema, SessionSchema } from "./schemas.js";

export const AuthenticationResponseSchema = z.strictObject({
  user: UserSchema,
  session: SessionSchema,
  token: SecretTokenSchema,
  tokenType: z.literal("Bearer"),
});
export type AuthenticationResponse = z.infer<typeof AuthenticationResponseSchema>;

export const CurrentSessionResponseSchema = z.strictObject({
  user: UserSchema,
  session: SessionSchema,
});
export type CurrentSessionResponse = z.infer<typeof CurrentSessionResponseSchema>;

import { TimestampSchema } from "../common/dates.js";

export const LoginResponseSchema = z.union([
  AuthenticationResponseSchema,
  z.strictObject({
    mfaRequired: z.literal(true),
    challengeToken: SecretTokenSchema,
    expiresAt: TimestampSchema,
  }),
]);
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const MfaStatusResponseSchema = z.strictObject({
  enabled: z.boolean(),
  enabledAt: TimestampSchema.nullable(),
  recoveryCodesRemaining: z.number().int().min(0).max(20),
});
export type MfaStatusResponse = z.infer<typeof MfaStatusResponseSchema>;

export const MfaEnrollmentResponseSchema = z.strictObject({
  enrollmentToken: SecretTokenSchema,
  expiresAt: TimestampSchema,
  otpAuthUri: z.url({ protocol: /^otpauth$/ }).max(4096),
});
export type MfaEnrollmentResponse = z.infer<typeof MfaEnrollmentResponseSchema>;

export const MfaRecoveryCodesResponseSchema = z.strictObject({
  recoveryCodes: z
    .array(
      z
        .string()
        .min(16)
        .max(128)
        .regex(/^[A-Za-z0-9-]+$/),
    )
    .min(1)
    .max(20),
});
export type MfaRecoveryCodesResponse = z.infer<typeof MfaRecoveryCodesResponseSchema>;
