import { z } from "zod";
import { TimestampSchema } from "../../common/dates.js";
import { pageSchema } from "../../common/pagination.js";
import { HttpsUrlSchema } from "../../common/text.js";
import { VerificationSchema } from "./schemas.js";

export const VerificationResponseSchema = z.strictObject({ verification: VerificationSchema });
export type VerificationResponse = z.infer<typeof VerificationResponseSchema>;

export const VerificationListResponseSchema = pageSchema(VerificationSchema);
export type VerificationListResponse = z.infer<typeof VerificationListResponseSchema>;

export const StartVerificationResponseSchema = z.strictObject({
  verification: VerificationSchema,
  redirectUrl: HttpsUrlSchema,
  expiresAt: TimestampSchema,
});
export type StartVerificationResponse = z.infer<typeof StartVerificationResponseSchema>;
