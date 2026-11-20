import { z } from "zod";
import { EnvironmentModeSchema } from "../../common/environment.js";
import { UuidSchema } from "../../common/identifiers.js";
import { MerchantKybResponseSchema } from "../../verifications/cases/schemas.js";
import { MerchantStatusSchema } from "../schemas.js";
import { MerchantOnboardingStepKeySchema, MerchantOnboardingStepSchema } from "./schemas.js";

export const MerchantOnboardingResponseSchema = z.strictObject({
  onboarding: z.strictObject({
    merchantId: UuidSchema,
    mode: EnvironmentModeSchema,
    merchantStatus: MerchantStatusSchema,
    kyb: MerchantKybResponseSchema.nullable(),
    steps: z
      .array(MerchantOnboardingStepSchema)
      .length(MerchantOnboardingStepKeySchema.options.length)
      .refine(
        (steps) => new Set(steps.map((step) => step.key)).size === steps.length,
        "Each onboarding step must appear exactly once.",
      ),
  }),
});

export type MerchantOnboardingResponse = z.infer<typeof MerchantOnboardingResponseSchema>;