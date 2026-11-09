import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { VerificationStatusSchema } from "../verifications/schemas.js";

export const BankVerificationMethodSchema = z.enum(["name_check", "test_transfer"]);
export type BankVerificationMethod = z.infer<typeof BankVerificationMethodSchema>;

export const BankVerificationSchema = z.strictObject({
  id: UuidSchema,
  bankAccountId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  paymentProviderCode: z.string().min(1).max(64),
  method: BankVerificationMethodSchema,
  status: VerificationStatusSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type BankVerification = z.infer<typeof BankVerificationSchema>;
