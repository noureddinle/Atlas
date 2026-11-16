import { z } from "zod";
import { VerificationProviderEnvironmentSchema } from "../schemas.js";

const ActivityListSchema = z
  .array(z.string().trim().min(1).max(128))
  .refine((values) => new Set(values).size === values.length, {
    message: "Activity categories must be unique",
  });

const AllowedCountriesSchema = z
  .array(
    z
      .string()
      .trim()
      .regex(/^[A-Z]{2}$/, "Must be an uppercase two-letter country code"),
  )
  .min(1)
  .refine((values) => new Set(values).size === values.length, {
    message: "Allowed countries must be unique",
  });

export const KybPolicySchema = z
  .strictObject({
    policyVersion: z.string().trim().min(1).max(128),
    providerEnvironment: VerificationProviderEnvironmentSchema,
    allowedCountries: AllowedCountriesSchema,
    prohibitedActivities: ActivityListSchema,
    lowRiskActivities: ActivityListSchema,
  })
  .superRefine((policy, ctx) => {
    const prohibited = new Set(policy.prohibitedActivities);

    for (const [index, activity] of policy.lowRiskActivities.entries()) {
      if (prohibited.has(activity)) {
        ctx.addIssue({
          code: "custom",
          path: ["lowRiskActivities", index],
          message: "Activity cannot be both prohibited and low risk",
        });
      }
    }
  });

export type KybPolicy = z.infer<typeof KybPolicySchema>;
