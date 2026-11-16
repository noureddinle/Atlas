import { describe, expect, it } from "vitest";
import { KybPolicySchema } from "../../src/verifications/kyb/policy.js";

const policy = {
  policyVersion: "sandbox-fixture-v1",
  providerEnvironment: "sandbox",
  allowedCountries: ["MA"],
  prohibitedActivities: ["sandbox_prohibited"],
  lowRiskActivities: ["sandbox_low_risk"],
};

describe("KYB policy provenance", () => {
  it("records the provider environment independently of payment mode", () => {
    expect(KybPolicySchema.parse(policy)).toEqual(policy);
    expect(KybPolicySchema.safeParse({ ...policy, providerEnvironment: "test" }).success).toBe(
      false,
    );
  });

  it("rejects legacy or ambiguous payment-mode policy inputs", () => {
    const { providerEnvironment: _environment, ...rules } = policy;

    expect(KybPolicySchema.safeParse({ ...rules, mode: "test" }).success).toBe(false);
    expect(KybPolicySchema.safeParse({ ...policy, mode: "test" }).success).toBe(false);
  });
});
