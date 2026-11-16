import { getVerificationConfig } from "@software/config";
import type { KybPolicy } from "@software/contract";
import { describe, expect, it } from "vitest";
import { createConfiguredKybPolicy } from "../../src/bootstrap/verifications.js";
import { getKybPolicy } from "../../src/modules/verifications/kyb/policy.js";

const productionPolicy: KybPolicy = {
  policyVersion: "synthetic-production-policy-v1",
  providerEnvironment: "production",
  allowedCountries: ["MA"],
  prohibitedActivities: ["synthetic_prohibited"],
  lowRiskActivities: ["synthetic_low_risk"],
};

describe("verification policy configuration", () => {
  it("selects development defaults only for sandbox evidence", () => {
    expect(createConfiguredKybPolicy(getVerificationConfig({}))?.providerEnvironment).toBe(
      "sandbox",
    );
    expect(
      createConfiguredKybPolicy(getVerificationConfig({ VOVE_ENVIRONMENT: "Production" })),
    ).toBeUndefined();
  });
  it("accepts an explicitly configured production policy", () => {
    const config = getVerificationConfig({
      VOVE_ENVIRONMENT: "Production",
      KYB_POLICY_JSON: JSON.stringify(productionPolicy),
    });
    const policy = createConfiguredKybPolicy(config);
    expect(getKybPolicy("production", policy)).toEqual(productionPolicy);
  });
  it.each(["sandbox", "production"] as const)(
    "requires policy for %s business evidence",
    (environment) => {
      expect(() => getKybPolicy(environment, undefined)).toThrow("A KYB policy must be configured");
    },
  );
  it("rejects a policy bound to another evidence environment", () => {
    expect(() => getKybPolicy("sandbox", productionPolicy)).toThrow("does not match");
    expect(() =>
      createConfiguredKybPolicy(
        getVerificationConfig({ KYB_POLICY_JSON: JSON.stringify(productionPolicy) }),
      ),
    ).toThrow("Invalid KYB_POLICY_JSON");
  });
  it.each([
    "{invalid-json",
    "{}",
    JSON.stringify({ ...productionPolicy, lowRiskActivities: ["synthetic_prohibited"] }),
  ])("rejects invalid policy configuration without echoing it", (json) => {
    expect(() =>
      createConfiguredKybPolicy(
        getVerificationConfig({ VOVE_ENVIRONMENT: "Production", KYB_POLICY_JSON: json }),
      ),
    ).toThrow("Invalid KYB_POLICY_JSON: provide a valid policy matching the provider environment.");
  });
});
