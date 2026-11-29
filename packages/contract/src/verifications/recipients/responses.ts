import { z } from "zod";
import { pageSchema } from "../../common/pagination.js";
import { RecipientVerificationSchema } from "./schemas.js";

export const RecipientVerificationResponseSchema = z.strictObject({
  verification: RecipientVerificationSchema,
});
export type RecipientVerificationResponse = z.infer<typeof RecipientVerificationResponseSchema>;

export const RecipientVerificationListResponseSchema = pageSchema(RecipientVerificationSchema);
export type RecipientVerificationListResponse = z.infer<
  typeof RecipientVerificationListResponseSchema
>;
