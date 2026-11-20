import type { MemberRole, MerchantOnboardingStep } from "@atlas/contract";
import type { VerificationCase } from "@atlas/db";
import type { VerificationProvider } from "@atlas/gateways";
import { AppError } from "@atlas/shared";

type PersonalCase = Pick<
  VerificationCase,
  | "id"
  | "merchant_id"
  | "subject_user_id"
  | "kind"
  | "status"
  | "provider_code"
  | "provider_environment"
  | "hosted_url_expires_at"
  | "link_request_id"
  | "link_completed_request_id"
>;

export interface PersonalVerificationContext {
  readonly merchantId: string;
  readonly userId: string;
  readonly role: MemberRole;
  readonly provider:
    | Pick<VerificationProvider, "code" | "environment" | "supportsLinkRenewal">
    | undefined;
  readonly verification: Readonly<PersonalCase> | undefined;
  readonly now: Date;
}

function personalStep(
  status: MerchantOnboardingStep["status"],
  actions: MerchantOnboardingStep["actions"] = [],
): MerchantOnboardingStep {
  return { key: "personal_verification", status, actions };
}

export function getPersonalVerificationStep({
  merchantId,
  userId,
  role,
  provider,
  verification,
  now,
}: PersonalVerificationContext): MerchantOnboardingStep {
  if (
    verification &&
    (verification.kind !== "kyc" ||
      verification.merchant_id !== merchantId ||
      verification.subject_user_id !== userId)
  ) {
    throw new AppError("not_found", "Verification case not found.");
  }

  if (role !== "owner") return personalStep("not_required");
  if (!provider) return personalStep("blocked", [{ type: "contact_support" }]);

  const current =
    verification?.provider_code === provider.code &&
    verification.provider_environment === provider.environment
      ? verification
      : undefined;

  if (!current) {
    return personalStep("not_started", [{ type: "start_verification", kind: "kyc" }]);
  }
  if (current.status === "verified") return personalStep("complete");
  if (current.status === "in_review") return personalStep("in_progress");

  if (current.status !== "pending" && current.status !== "rejected") {
    return personalStep("blocked", [{ type: "contact_support" }]);
  }

  const renewing =
    current.link_request_id !== null &&
    current.link_request_id !== current.link_completed_request_id;

  if (renewing) return personalStep("in_progress");

  if (current.status === "pending") {
    const expiry = current.hosted_url_expires_at;

    if (expiry === null) return personalStep("in_progress");

    if (expiry.getTime() > now.getTime()) {
      return personalStep("action_required", [
        { type: "continue_verification", verificationId: current.id },
      ]);
    }
  }

  if (provider.supportsLinkRenewal("kyc")) {
    return personalStep("action_required", [
      { type: "resubmit_verification", verificationId: current.id },
    ]);
  }

  return personalStep("blocked", [{ type: "contact_support" }]);
}
