import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";
import { MerchantModeParamsSchema } from "../../common/params.js";
import { BankVerificationMethodSchema } from "./schemas.js";

export const BankVerificationCollectionParamsSchema = MerchantModeParamsSchema.extend({
  bankAccountId: UuidSchema,
});
export type BankVerificationCollectionParams = z.infer<
  typeof BankVerificationCollectionParamsSchema
>;

export const BankVerificationParamsSchema = BankVerificationCollectionParamsSchema.extend({
  verificationId: UuidSchema,
});
export type BankVerificationParams = z.infer<typeof BankVerificationParamsSchema>;

export const StartBankVerificationBodySchema = z.strictObject({
  method: BankVerificationMethodSchema,
});
export type StartBankVerificationBody = z.infer<typeof StartBankVerificationBodySchema>;
