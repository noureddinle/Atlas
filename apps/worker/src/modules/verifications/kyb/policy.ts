import {
  type EnvironmentMode,
  type KybPolicy,
  KybPolicySchema,
} from "@software/contract";

/**
 * Sandbox placeholders for fictional verification scenarios.
 * Bump policyVersion whenever these values change.
 */
const SANDBOX_POLICY = {
  policyVersion: "sandbox-placeholder-v1",
  mode: "test",
  allowedCountries: ["MA"],
  prohibitedActivities: ["sandbox_prohibited"],
  lowRiskActivities: ["sandbox_low_risk"],
} satisfies KybPolicy;

export function getKybPolicy(mode: EnvironmentMode): KybPolicy {
  if (mode !== "test") {
    throw new Error("KYB policy is configured for test mode only.");
  }

  return KybPolicySchema.parse(SANDBOX_POLICY);
}