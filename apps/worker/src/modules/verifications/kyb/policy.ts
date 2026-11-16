import {
  type KybPolicy,
  KybPolicySchema,
  type VerificationProviderEnvironment,
} from "@software/contract";

/**
 * Sandbox placeholders for fictional verification scenarios.
 * Bump policyVersion whenever these values change.
 */
const SANDBOX_POLICY = {
  policyVersion: "sandbox-placeholder-v2",
  providerEnvironment: "sandbox",
  allowedCountries: ["MA"],
  prohibitedActivities: ["sandbox_prohibited"],
  lowRiskActivities: ["sandbox_low_risk"],
} satisfies KybPolicy;

export function getKybPolicy(providerEnvironment: VerificationProviderEnvironment): KybPolicy {
  if (providerEnvironment !== "sandbox") {
    throw new Error("KYB policy is configured for the sandbox provider environment only.");
  }

  return KybPolicySchema.parse(SANDBOX_POLICY);
}
