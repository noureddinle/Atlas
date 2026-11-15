import { z } from "zod";
import { CsrfTokenSchema } from "../common/headers.js";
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

export const BrowserSessionResponseSchema = CurrentSessionResponseSchema.extend({
  csrfToken: CsrfTokenSchema,
});
export type BrowserSessionResponse = z.infer<typeof BrowserSessionResponseSchema>;

import { TimestampSchema } from "../common/dates.js";

export const MfaChallengeResponseSchema = z.strictObject({
  mfaRequired: z.literal(true),
  challengeToken: SecretTokenSchema,
  expiresAt: TimestampSchema,
});
export const LoginResponseSchema = z.union([
  AuthenticationResponseSchema,
  MfaChallengeResponseSchema,
]);
export const BrowserLoginResponseSchema = z.union([
  BrowserSessionResponseSchema,
  MfaChallengeResponseSchema,
]);
export type BrowserLoginResponse = z.infer<typeof BrowserLoginResponseSchema>;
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
