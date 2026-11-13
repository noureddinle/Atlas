import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";
import { MerchantModeParamsSchema } from "../../common/params.js";
import { AccountVerificationMethodSchema } from "./schemas.js";

export const AccountVerificationCollectionParamsSchema = MerchantModeParamsSchema.extend({
  accountId: UuidSchema,
});
export type AccountVerificationCollectionParams = z.infer<
  typeof AccountVerificationCollectionParamsSchema
>;

export const AccountVerificationParamsSchema = AccountVerificationCollectionParamsSchema.extend({
  verificationId: UuidSchema,
});
export type AccountVerificationParams = z.infer<typeof AccountVerificationParamsSchema>;

export const StartAccountVerificationBodySchema = z.strictObject({
  method: AccountVerificationMethodSchema,
});
export type StartAccountVerificationBody = z.infer<typeof StartAccountVerificationBodySchema>;
