import { z } from "zod";
import { pageSchema } from "../../common/pagination.js";
import { AccountVerificationSchema } from "./schemas.js";

export const AccountVerificationResponseSchema = z.strictObject({
  verification: AccountVerificationSchema,
});
export type AccountVerificationResponse = z.infer<typeof AccountVerificationResponseSchema>;

export const AccountVerificationListResponseSchema = pageSchema(AccountVerificationSchema);
export type AccountVerificationListResponse = z.infer<typeof AccountVerificationListResponseSchema>;
