import { z } from "zod";
import { TimestampSchema } from "../../common/dates.js";
import { UuidSchema } from "../../common/identifiers.js";
import { VerificationStatusSchema } from "../schemas.js";

export const RecipientVerificationMethodSchema = z.enum(["name_check", "test_transfer"]);
export type RecipientVerificationMethod = z.infer<typeof RecipientVerificationMethodSchema>;

export const RecipientVerificationSchema = z.strictObject({
  id: UuidSchema,
  recipientId: UuidSchema,
  merchantId: UuidSchema,
  paymentProviderCode: z.string().min(1).max(64),
  method: RecipientVerificationMethodSchema,
  status: VerificationStatusSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type RecipientVerification = z.infer<typeof RecipientVerificationSchema>;
