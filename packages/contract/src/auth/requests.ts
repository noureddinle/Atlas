import { z } from "zod";
import { DisplayNameSchema, EmailSchema, LocaleSchema, PhoneSchema } from "../common/text.js";
import { ExistingPasswordSchema, PasswordSchema, SecretTokenSchema } from "./schemas.js";

export const RegisterBodySchema = z.strictObject({
  email: EmailSchema,
  password: PasswordSchema,
  fullName: DisplayNameSchema,
  phone: PhoneSchema.optional(),
  preferredLang: LocaleSchema.optional(),
});
export type RegisterBody = z.infer<typeof RegisterBodySchema>;

export const LoginBodySchema = z.strictObject({
  email: EmailSchema,
  password: ExistingPasswordSchema,
});
export type LoginBody = z.infer<typeof LoginBodySchema>;

export const RequestPasswordResetBodySchema = z.strictObject({ email: EmailSchema });
export type RequestPasswordResetBody = z.infer<typeof RequestPasswordResetBodySchema>;

export const ResetPasswordBodySchema = z.strictObject({
  token: SecretTokenSchema,
  password: PasswordSchema,
});
export type ResetPasswordBody = z.infer<typeof ResetPasswordBodySchema>;

export const VerifyEmailBodySchema = z.strictObject({ token: SecretTokenSchema });
export type VerifyEmailBody = z.infer<typeof VerifyEmailBodySchema>;

export const ChangePasswordBodySchema = z.strictObject({
  currentPassword: ExistingPasswordSchema,
  newPassword: PasswordSchema,
});
export type ChangePasswordBody = z.infer<typeof ChangePasswordBodySchema>;

import { MfaProofSchema } from "./schemas.js";

export const VerifyLoginMfaBodySchema = z.strictObject({
  challengeToken: SecretTokenSchema,
  proof: MfaProofSchema,
});
export type VerifyLoginMfaBody = z.infer<typeof VerifyLoginMfaBodySchema>;

export const StartMfaEnrollmentBodySchema = z.strictObject({
  currentPassword: ExistingPasswordSchema,
});
export type StartMfaEnrollmentBody = z.infer<typeof StartMfaEnrollmentBodySchema>;

export const ConfirmMfaEnrollmentBodySchema = z.strictObject({
  enrollmentToken: SecretTokenSchema,
  code: z
    .string()
    .length(6)
    .regex(/^[0-9]{6}$/),
});
export type ConfirmMfaEnrollmentBody = z.infer<typeof ConfirmMfaEnrollmentBodySchema>;

export const ManageMfaBodySchema = z.strictObject({
  currentPassword: ExistingPasswordSchema,
  proof: MfaProofSchema,
});
export type ManageMfaBody = z.infer<typeof ManageMfaBodySchema>;

export const RequestEmailChangeBodySchema = z.strictObject({
  newEmail: EmailSchema,
  currentPassword: ExistingPasswordSchema,
});
export type RequestEmailChangeBody = z.infer<typeof RequestEmailChangeBodySchema>;

export const ConfirmEmailChangeBodySchema = z.strictObject({ token: SecretTokenSchema });
export type ConfirmEmailChangeBody = z.infer<typeof ConfirmEmailChangeBodySchema>;
