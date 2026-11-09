import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";

export const VerificationMethodSchema = z.enum(["mon_eid", "provider_kyc"]);
export type VerificationMethod = z.infer<typeof VerificationMethodSchema>;

export const VerificationStatusSchema = z.enum(["pending", "verified", "rejected", "expired"]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const VerificationLevelSchema = z.enum(["level_1", "level_2", "level_3"]);
export type VerificationLevel = z.infer<typeof VerificationLevelSchema>;

const verificationFields = {
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  method: VerificationMethodSchema,
  paymentProviderCode: z.string().min(1).max(64),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
};
export const VerificationSchema = z.discriminatedUnion("status", [
  z.strictObject({
    ...verificationFields,
    status: z.literal("verified"),
    level: VerificationLevelSchema,
  }),
  z.strictObject({
    ...verificationFields,
    status: z.enum(["pending", "rejected", "expired"]),
    level: z.null(),
  }),
]);
export type Verification = z.infer<typeof VerificationSchema>;
