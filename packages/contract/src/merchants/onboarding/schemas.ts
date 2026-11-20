import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";
import { VerificationCaseKindSchema } from "../../verifications/schemas.js";
import { CreateMerchantBodySchema } from "../requests.js";

export const MerchantOnboardingStepKeySchema = z.enum([
  "business_profile",
  "business_verification",
  "personal_verification",
  "payout_account",
  "payment_setup",
]);

export type MerchantOnboardingStepKey = z.infer<
  typeof MerchantOnboardingStepKeySchema
>;

export const MerchantOnboardingStepStatusSchema = z.enum([
  "not_started",
  "in_progress",
  "action_required",
  "complete",
  "blocked",
  "not_required",
]);

export type MerchantOnboardingStepStatus = z.infer<
  typeof MerchantOnboardingStepStatusSchema
>;

export const MerchantOnboardingProfileFieldSchema = CreateMerchantBodySchema.omit({
  type: true,
  logoUrl: true,
}).keyof();

export type MerchantOnboardingProfileField = z.infer<
  typeof MerchantOnboardingProfileFieldSchema
>;

/** Navigation hints. Mutations still use their existing authorized endpoints. */
export const MerchantOnboardingActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("complete_profile"),
    fields: z
      .array(MerchantOnboardingProfileFieldSchema)
      .min(1)
      .max(MerchantOnboardingProfileFieldSchema.options.length),
  }),
  z.strictObject({
    type: z.literal("start_verification"),
    kind: VerificationCaseKindSchema,
  }),
  z.strictObject({
    type: z.literal("continue_verification"),
    verificationId: UuidSchema,
  }),
  z.strictObject({
    type: z.literal("resubmit_verification"),
    verificationId: UuidSchema,
  }),
  z.strictObject({
    type: z.literal("add_account"),
  }),
  z.strictObject({
    type: z.literal("verify_account"),
    accountId: UuidSchema,
    paymentProviderCode: z.string().min(1).max(64),
  }),
  z.strictObject({
    type: z.literal("contact_support"),
  }),
]);

export type MerchantOnboardingAction = z.infer<
  typeof MerchantOnboardingActionSchema
>;

export const MerchantOnboardingStepSchema = z.strictObject({
  key: MerchantOnboardingStepKeySchema,
  status: MerchantOnboardingStepStatusSchema,
  actions: z.array(MerchantOnboardingActionSchema).max(8),
});

export type MerchantOnboardingStep = z.infer<
  typeof MerchantOnboardingStepSchema
>;