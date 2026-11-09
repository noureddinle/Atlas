import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";
import { MerchantModeParamsSchema } from "../../common/params.js";
import { VerificationMethodSchema } from "./schemas.js";

export const VerificationParamsSchema = MerchantModeParamsSchema.extend({
  verificationId: UuidSchema,
});
export type VerificationParams = z.infer<typeof VerificationParamsSchema>;

export const StartVerificationBodySchema = z.strictObject({ method: VerificationMethodSchema });
export type StartVerificationBody = z.infer<typeof StartVerificationBodySchema>;
