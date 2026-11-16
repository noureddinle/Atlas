import type { VerificationConfig } from "@software/config";
import { type KybPolicy, KybPolicySchema } from "@software/contract";

/** Development defaults are selected at composition, outside the decision engine. */
const sandboxPolicy = {
  policyVersion: "sandbox-placeholder-v2",
  providerEnvironment: "sandbox",
  allowedCountries: ["MA"],
  prohibitedActivities: ["sandbox_prohibited"],
  lowRiskActivities: ["sandbox_low_risk"],
} satisfies KybPolicy;

export function createConfiguredKybPolicy(config: VerificationConfig): KybPolicy | undefined {
  if (config.KYB_POLICY_JSON === undefined) {
    return config.providerEnvironment === "sandbox"
      ? KybPolicySchema.parse(sandboxPolicy)
      : undefined;
  }
  try {
    const policy = KybPolicySchema.parse(JSON.parse(config.KYB_POLICY_JSON));
    if (policy.providerEnvironment !== config.providerEnvironment) throw new Error();
    return policy;
  } catch {
    // Never echo the supplied policy or JSON parser error into startup logs.
    throw new Error(
      "Invalid KYB_POLICY_JSON: provide a valid policy matching the provider environment.",
    );
  }
}
