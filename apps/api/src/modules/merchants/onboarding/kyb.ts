import type { MerchantKybResponse, MerchantOnboardingStep, MerchantStatus } from "@atlas/contract";
import type { VerificationCase } from "@atlas/db";
import type { VerificationProvider } from "@atlas/gateways";
import { AppError } from "@atlas/shared";

type BusinessCase = Pick<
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

export interface BusinessVerificationContext {
  readonly merchantId: string;
  readonly merchantStatus: MerchantStatus;
  readonly profileComplete: boolean;
  readonly provider:
    | Pick<VerificationProvider, "code" | "environment" | "supportsLinkRenewal">
    | undefined;
  readonly verification: Readonly<BusinessCase> | undefined;
  readonly assessment: Readonly<MerchantKybResponse> | null;
  readonly now: Date;
}

function businessStep(
  status: MerchantOnboardingStep["status"],
  actions: MerchantOnboardingStep["actions"] = [],
): MerchantOnboardingStep {
  return { key: "business_verification", status, actions };
}

export function getBusinessVerificationStep({
  merchantId,
  merchantStatus,
  profileComplete,
  provider,
  verification,
  assessment,
  now,
}: BusinessVerificationContext): MerchantOnboardingStep {
  if (
    verification &&
    (verification.kind !== "kyb" ||
      verification.merchant_id !== merchantId ||
      verification.subject_user_id !== null)
  ) {
    throw new AppError("not_found", "Verification case not found.");
  }

  const current =
    provider &&
    verification?.provider_code === provider.code &&
    verification.provider_environment === provider.environment
      ? verification
      : undefined;

  if (
    assessment &&
    (!provider ||
      assessment.providerEnvironment !== provider.environment ||
      assessment.verificationId !== (current?.id ?? null))
  ) {
    throw new AppError("not_found", "Verification case not found.");
  }

  if (merchantStatus === "suspended" || merchantStatus === "rejected") {
    return businessStep("blocked", [{ type: "contact_support" }]);
  }
  if (merchantStatus === "approved") return businessStep("complete");
  if (!profileComplete) return businessStep("blocked");
  if (!provider) return businessStep("blocked", [{ type: "contact_support" }]);

  if (!current) {
    return businessStep("not_started", [{ type: "start_verification", kind: "kyb" }]);
  }

  const renewing =
    current.link_request_id !== null &&
    current.link_request_id !== current.link_completed_request_id;

  if (renewing || current.status === "in_review") return businessStep("in_progress");

  if (current.status === "pending") {
    const expiry = current.hosted_url_expires_at;

    if (expiry === null) return businessStep("in_progress");

    if (expiry.getTime() > now.getTime()) {
      return businessStep("action_required", [
        { type: "continue_verification", verificationId: current.id },
      ]);
    }

    return businessStep("blocked", [{ type: "contact_support" }]);
  }

  if (!assessment || (current.status !== "completed" && current.status !== "rejected")) {
    return businessStep("blocked", [{ type: "contact_support" }]);
  }
  if (assessment.status === "approved") return businessStep("complete");

  if (assessment.status === "action_required") {
    if (!assessment.reasons.some((reason) => reason.fixable)) {
      return businessStep("in_progress");
    }

    if (provider.supportsLinkRenewal("kyb")) {
      return businessStep("action_required", [
        { type: "resubmit_verification", verificationId: current.id },
      ]);
    }
  }

  return businessStep("blocked", [{ type: "contact_support" }]);
}
