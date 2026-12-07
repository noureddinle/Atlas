import { z } from "zod";

export const accountOnboardingEnvSchema = z.object({
  ACCOUNT_ONBOARDING_PROVIDER_CODE: z
    .string()
    .regex(/^[a-z0-9_-]{1,64}$/, "Must be a payment provider code")
    .optional(),
});

export type AccountOnboardingConfig = z.infer<typeof accountOnboardingEnvSchema>;
