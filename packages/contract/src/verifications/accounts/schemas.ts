import { z } from "zod";
import { TimestampSchema } from "../../common/dates.js";
import { EnvironmentModeSchema } from "../../common/environment.js";
import { UuidSchema } from "../../common/identifiers.js";
import { VerificationStatusSchema } from "../schemas.js";

export const AccountVerificationMethodSchema = z.enum(["name_check", "test_transfer"]);
export type AccountVerificationMethod = z.infer<typeof AccountVerificationMethodSchema>;

export const AccountVerificationSchema = z.strictObject({
  id: UuidSchema,
  accountId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  paymentProviderCode: z.string().min(1).max(64),
  method: AccountVerificationMethodSchema,
  status: VerificationStatusSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type AccountVerification = z.infer<typeof AccountVerificationSchema>;
