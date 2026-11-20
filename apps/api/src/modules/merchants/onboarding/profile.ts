import {
  CreateMerchantBodySchema,
  type MerchantOnboardingProfileField,
  type MerchantOnboardingStep,
  UpdateMerchantDraftBodySchema,
  UpdateMerchantProfileBodySchema,
} from "@atlas/contract";
import type { Merchant } from "@atlas/db";

type BusinessProfile = Pick<
  Merchant,
  "type" | "status" | "legal_name" | "display_name" | "ice" | "rc_number" | "ae_number"
>;

const PROFILE_EDITABLE_FIELDS = new Set<string>(UpdateMerchantProfileBodySchema.keyof().options);
const DRAFT_EDITABLE_FIELDS = new Set<string>(UpdateMerchantDraftBodySchema.keyof().options);

export function getBusinessProfileStep(
  merchant: Readonly<BusinessProfile>,
): MerchantOnboardingStep {
  const fields = CreateMerchantBodySchema.shape;
  const missing: MerchantOnboardingProfileField[] = [];

  if (!fields.legalName.safeParse(merchant.legal_name).success) missing.push("legalName");
  if (!fields.displayName.safeParse(merchant.display_name).success) missing.push("displayName");

  const registrationField = merchant.type === "company" ? "rcNumber" : "aeNumber";
  const registrationValue = merchant.type === "company" ? merchant.rc_number : merchant.ae_number;

  if (
    !registrationValue?.trim() ||
    !fields[registrationField].safeParse(registrationValue).success
  ) {
    missing.push(registrationField);
  }

  if (merchant.ice !== null && !fields.ice.safeParse(merchant.ice).success) {
    missing.push("ice");
  }

  if (missing.length === 0) {
    return { key: "business_profile", status: "complete", actions: [] };
  }

  const editable = missing.every(
    (field) =>
      PROFILE_EDITABLE_FIELDS.has(field) ||
      (merchant.status === "draft" && DRAFT_EDITABLE_FIELDS.has(field)),
  );

  if (!editable) {
    return {
      key: "business_profile",
      status: "blocked",
      actions: [{ type: "contact_support" }],
    };
  }

  return {
    key: "business_profile",
    status: "action_required",
    actions: [{ type: "complete_profile", fields: missing }],
  };
}
