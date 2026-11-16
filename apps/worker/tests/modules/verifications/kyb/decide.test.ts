import type {
  KybActionRequiredReasonCode,
  KybFacts,
  KybRejectionReasonCode,
} from "@software/contract";
import { describe, expect, it } from "vitest";
import {
  decideKyb,
  KYB_RULESET_VERSION,
} from "../../../../src/modules/verifications/kyb/decide.js";
import { getKybPolicy } from "../../../../src/modules/verifications/kyb/policy.js";

const CLEAN_FACTS: KybFacts = {
  companyFound: true,
  companyActive: true,
  nameMatches: true,
  registrationMatches: true,
  ownersIdentified: true,
  ownersVerified: true,
  sanctionsHit: "none",
  pepHit: "none",
  documentsValid: true,
  activityCategory: "sandbox_low_risk",
  country: "MA",
};

function evaluate(patch: Partial<KybFacts> = {}) {
  return decideKyb(
    { ...CLEAN_FACTS, ...patch },
    getKybPolicy("test"),
  );
}

const rejectionCases: [
  Partial<KybFacts>,
  KybRejectionReasonCode,
][] = [
  [{ companyFound: false }, "company_not_found"],
  [{ companyActive: false }, "company_inactive"],
  [{ sanctionsHit: "confirmed" }, "sanctions_confirmed"],
  [{ activityCategory: "sandbox_prohibited" }, "prohibited_activity"],
  [{ country: "FR" }, "country_not_supported"],
];

const actionCases: [
  Partial<KybFacts>,
  KybActionRequiredReasonCode,
][] = [
  [{ nameMatches: false }, "name_mismatch"],
  [{ registrationMatches: false }, "registration_mismatch"],
  [{ ownersIdentified: false }, "owner_missing"],
  [{ ownersVerified: false }, "owner_not_verified"],
  [{ documentsValid: false }, "document_invalid"],
  [{ sanctionsHit: "possible" }, "sanctions_possible_match"],
  [{ pepHit: "possible" }, "pep_match"],
  [{ pepHit: "confirmed" }, "pep_match"],
  [{ activityCategory: "sandbox_unclassified" }, "activity_needs_clarification"],
];

describe("KYB decision rules", () => {
  it("approves complete positive evidence and records both versions", () => {
    expect(evaluate()).toEqual({
      decision: "approved",
      reasons: [],
      rulesetVersion: KYB_RULESET_VERSION,
      policyVersion: getKybPolicy("test").policyVersion,
    });
  });

  it.each(rejectionCases)("rejects %j with %s", (patch, reason) => {
    const result = evaluate(patch);

    expect(result.decision).toBe("rejected");
    expect(result.reasons).toEqual([reason]);
  });

  it.each(actionCases)("holds %j with %s", (patch, reason) => {
    const result = evaluate(patch);

    expect(result.decision).toBe("action_required");
    expect(result.reasons).toEqual([reason]);
  });

  it.each(Object.keys(CLEAN_FACTS) as (keyof KybFacts)[])(
    "holds when %s is unknown",
    (key) => {
      const result = evaluate({ [key]: null });

      expect(result.decision).toBe("action_required");
      expect(result.reasons).toEqual(["missing_information"]);
    },
  );

  it("collects rejection reasons and gives them priority over corrections", () => {
    const result = evaluate({
      companyFound: false,
      companyActive: false,
      sanctionsHit: "confirmed",
      activityCategory: "sandbox_prohibited",
      country: "FR",
      nameMatches: false,
    });

    expect(result.decision).toBe("rejected");
    expect(result.reasons).toEqual([
      "company_not_found",
      "company_inactive",
      "sanctions_confirmed",
      "prohibited_activity",
      "country_not_supported",
    ]);
  });

  it("collects multiple correction and hold reasons", () => {
    const result = evaluate({
      country: null,
      nameMatches: false,
      documentsValid: false,
      pepHit: "possible",
      activityCategory: "sandbox_unclassified",
    });

    expect(result.decision).toBe("action_required");
    expect(result.reasons).toEqual([
      "missing_information",
      "name_mismatch",
      "document_invalid",
      "pep_match",
      "activity_needs_clarification",
    ]);
  });

  it.each([
    ["an unknown screening value", { sanctionsHit: "unrecognized" }],
    ["a string boolean", { companyFound: "true" }],
    ["an omitted fact", { ownersVerified: undefined }],
  ] as const)("holds malformed evidence: %s", (_label, patch) => {
    // Deliberately bypass static types to exercise runtime validation.
    const facts = { ...CLEAN_FACTS, ...patch } as unknown as KybFacts;

    const result = decideKyb(facts, getKybPolicy("test"));

    expect(result.decision).toBe("action_required");
    expect(result.reasons).toEqual(["missing_information"]);
  });

  it("rejects conflicting policy classifications", () => {
    const policy = getKybPolicy("test");

    expect(() =>
      decideKyb(CLEAN_FACTS, {
        ...policy,
        prohibitedActivities: [
          ...policy.prohibitedActivities,
          ...policy.lowRiskActivities,
        ],
      }),
    ).toThrow();
  });

  it("refuses to select the sandbox policy for live mode", () => {
    expect(() => getKybPolicy("live")).toThrow();
  });

  it("is deterministic and does not mutate its inputs", () => {
    const facts = { ...CLEAN_FACTS };
    const policy = getKybPolicy("test");
    const before = structuredClone({ facts, policy });

    expect(decideKyb(facts, policy)).toEqual(decideKyb(facts, policy));
    expect({ facts, policy }).toEqual(before);
  });
});