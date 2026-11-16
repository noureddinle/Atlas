import {
  type KybActionRequiredReasonCode,
  type KybDecisionResult,
  type KybFacts,
  KybFactsSchema,
  type KybPolicy,
  KybPolicySchema,
  type KybRejectionReasonCode,
} from "@software/contract";

export const KYB_RULESET_VERSION = "kyb-v1";

const REQUIRED_FACTS = [
  "companyFound",
  "companyActive",
  "nameMatches",
  "registrationMatches",
  "ownersIdentified",
  "ownersVerified",
  "sanctionsHit",
  "pepHit",
  "documentsValid",
  "activityCategory",
  "country",
] as const satisfies readonly (keyof KybFacts)[];

export function decideKyb(
  factsInput: KybFacts,
  policyInput: KybPolicy,
): KybDecisionResult {
  const policy = KybPolicySchema.parse(policyInput);
  const parsedFacts = KybFactsSchema.safeParse(factsInput);

  const versions = {
    rulesetVersion: KYB_RULESET_VERSION,
    policyVersion: policy.policyVersion,
  };

  if (!parsedFacts.success) {
    return {
      ...versions,
      decision: "action_required",
      reasons: ["missing_information"],
    };
  }

  const facts = parsedFacts.data;
  const rejectionReasons: KybRejectionReasonCode[] = [];

  if (facts.companyFound === false) {
    rejectionReasons.push("company_not_found");
  }

  if (facts.companyActive === false) {
    rejectionReasons.push("company_inactive");
  }

  if (facts.sanctionsHit === "confirmed") {
    rejectionReasons.push("sanctions_confirmed");
  }

  if (
    facts.activityCategory !== null &&
    policy.prohibitedActivities.includes(facts.activityCategory)
  ) {
    rejectionReasons.push("prohibited_activity");
  }

  if (
    facts.country !== null &&
    !policy.allowedCountries.includes(facts.country)
  ) {
    rejectionReasons.push("country_not_supported");
  }

  if (rejectionReasons.length > 0) {
    return {
      ...versions,
      decision: "rejected",
      reasons: rejectionReasons,
    };
  }

  const actionReasons: KybActionRequiredReasonCode[] = [];

  if (REQUIRED_FACTS.some((key) => facts[key] === null)) {
    actionReasons.push("missing_information");
  }

  if (facts.nameMatches === false) {
    actionReasons.push("name_mismatch");
  }

  if (facts.registrationMatches === false) {
    actionReasons.push("registration_mismatch");
  }

  if (facts.ownersIdentified === false) {
    actionReasons.push("owner_missing");
  }

  if (facts.ownersVerified === false) {
    actionReasons.push("owner_not_verified");
  }

  if (facts.documentsValid === false) {
    actionReasons.push("document_invalid");
  }

  if (facts.sanctionsHit === "possible") {
    actionReasons.push("sanctions_possible_match");
  }

  if (facts.pepHit === "possible" || facts.pepHit === "confirmed") {
    actionReasons.push("pep_match");
  }

  if (
    facts.activityCategory !== null &&
    !policy.lowRiskActivities.includes(facts.activityCategory)
  ) {
    actionReasons.push("activity_needs_clarification");
  }

  if (actionReasons.length > 0) {
    return {
      ...versions,
      decision: "action_required",
      reasons: actionReasons,
    };
  }

  return {
    ...versions,
    decision: "approved",
    reasons: [],
  };
}