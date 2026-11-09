import { z } from "zod";
import { pageSchema } from "../../common/pagination.js";
import { BankVerificationSchema } from "./schemas.js";

export const BankVerificationResponseSchema = z.strictObject({
  verification: BankVerificationSchema,
});
export type BankVerificationResponse = z.infer<typeof BankVerificationResponseSchema>;

export const BankVerificationListResponseSchema = pageSchema(BankVerificationSchema);
export type BankVerificationListResponse = z.infer<typeof BankVerificationListResponseSchema>;
