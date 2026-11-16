import {
  type KybPolicy,
  KybPolicySchema,
  type VerificationProviderEnvironment,
} from "@software/contract";

export function getKybPolicy(
  providerEnvironment: VerificationProviderEnvironment,
  configuredPolicy: KybPolicy | undefined,
): KybPolicy {
  if (!configuredPolicy)
    throw new Error("A KYB policy must be configured before evaluating business evidence.");
  const policy = KybPolicySchema.parse(configuredPolicy);
  if (policy.providerEnvironment !== providerEnvironment)
    throw new Error("KYB policy does not match the evidence environment.");
  return policy;
}
