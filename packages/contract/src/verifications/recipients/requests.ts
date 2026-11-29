import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";
import { MerchantParamsSchema } from "../../common/params.js";
import { RecipientVerificationMethodSchema } from "./schemas.js";

export const RecipientVerificationCollectionParamsSchema = MerchantParamsSchema.extend({
  recipientId: UuidSchema,
});
export type RecipientVerificationCollectionParams = z.infer<
  typeof RecipientVerificationCollectionParamsSchema
>;

export const RecipientVerificationParamsSchema = RecipientVerificationCollectionParamsSchema.extend(
  {
    verificationId: UuidSchema,
  },
);
export type RecipientVerificationParams = z.infer<typeof RecipientVerificationParamsSchema>;

export const StartRecipientVerificationBodySchema = z.strictObject({
  method: RecipientVerificationMethodSchema,
});
export type StartRecipientVerificationBody = z.infer<typeof StartRecipientVerificationBodySchema>;
