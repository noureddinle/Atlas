import { z } from "zod";
import { TimestampSchema } from "../../common/dates.js";
import { UuidSchema } from "../../common/identifiers.js";
import { KybDecisionSchema } from "../kyb/decisions.js";
import { KybMerchantReasonSchema } from "../kyb/reasons.js";
import {
  VerificationCaseKindSchema,
  VerificationCaseStatusSchema,
  VerificationProviderEnvironmentSchema,
} from "../schemas.js";

export const VerificationCaseParamsSchema = z.strictObject({
  merchantId: UuidSchema,
  verificationId: UuidSchema,
});
export const VerificationCaseCollectionParamsSchema = z.strictObject({ merchantId: UuidSchema });
export const StartVerificationCaseBodySchema = z.strictObject({ kind: VerificationCaseKindSchema });
export type StartVerificationCaseBody = z.infer<typeof StartVerificationCaseBodySchema>;
export const HostedVerificationCaseSchema = z.strictObject({
  id: UuidSchema,
  kind: VerificationCaseKindSchema,
  status: VerificationCaseStatusSchema,
  providerEnvironment: VerificationProviderEnvironmentSchema,
  hostedUrl: z.url().nullable(),
  hostedUrlExpiresAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export const HostedVerificationCaseResponseSchema = z.strictObject({
  verification: HostedVerificationCaseSchema,
});
export type HostedVerificationCaseResponse = z.infer<typeof HostedVerificationCaseResponseSchema>;
export const AcceptedVerificationCaseResponseSchema = z.strictObject({
  verificationId: UuidSchema,
});
export const MerchantKybResponseSchema = z.strictObject({
  verificationId: UuidSchema.nullable(),
  providerEnvironment: VerificationProviderEnvironmentSchema,
  status: z.enum(["pending", ...KybDecisionSchema.options]),
  reasons: z.array(KybMerchantReasonSchema),
  /** Current merchant approval; sandbox decisions never alter it. */
  productionApproved: z.boolean(),
});
export type MerchantKybResponse = z.infer<typeof MerchantKybResponseSchema>;
