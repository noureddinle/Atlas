import { z } from "zod";
import { EnvironmentModeSchema } from "../../common/environment.js";
import { UuidSchema } from "../../common/identifiers.js";

/** Scoped references only; financial facts come from stored rows or authenticated reports. */
export const ProcessBankVerificationPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  bankAccountId: UuidSchema,
  paymentProviderId: z.number().int().min(1).max(32767),
  verificationId: UuidSchema,
});

export type ProcessBankVerificationPayload = z.infer<typeof ProcessBankVerificationPayloadSchema>;
