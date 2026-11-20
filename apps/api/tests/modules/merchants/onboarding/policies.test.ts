import { MerchantOnboardingStepSchema } from "@atlas/contract";
import { describe, expect, it } from "vitest";
import {
  type FinancialOnboardingContext,
  getPaymentSetupStep,
  getPayoutAccountStep,
} from "../../../../src/modules/merchants/onboarding/financials.js";
import {
  type BusinessVerificationContext,
  getBusinessVerificationStep,
} from "../../../../src/modules/merchants/onboarding/kyb.js";
import {
  getPersonalVerificationStep,
  type PersonalVerificationContext,
} from "../../../../src/modules/merchants/onboarding/kyc.js";
import { getBusinessProfileStep } from "../../../../src/modules/merchants/onboarding/profile.js";

const merchantId = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000002";
const caseId = "00000000-0000-4000-8000-000000000003";
const otherId = "00000000-0000-4000-8000-000000000004";
const now = new Date("2026-11-20T12:00:00Z");
const provider = {
  code: "fixture",
  environment: "sandbox" as const,
  supportsLinkRenewal: () => true,
};

function personal(): PersonalVerificationContext {
  return {
    merchantId,
    userId,
    role: "owner",
    provider,
    now,
    verification: {
      id: caseId,
      merchant_id: merchantId,
      subject_user_id: userId,
      kind: "kyc",
      status: "pending",
      provider_code: provider.code,
      provider_environment: provider.environment,
      hosted_url_expires_at: new Date(now.getTime() + 60_000),
      link_request_id: null,
      link_completed_request_id: null,
    },
  };
}

function business(): BusinessVerificationContext {
  const current = personal().verification;
  if (!current) throw new Error("Missing case fixture");
  return {
    merchantId,
    merchantStatus: "under_review",
    profileComplete: true,
    provider,
    now,
    verification: { ...current, kind: "kyb", subject_user_id: null, status: "completed" },
    assessment: {
      verificationId: caseId,
      providerEnvironment: "sandbox",
      status: "action_required",
      productionApproved: false,
      reasons: [{ messageKey: "kyb.update_company_name", fixable: true }],
    },
  };
}

function financial(): FinancialOnboardingContext {
  return {
    merchantStatus: "approved",
    mode: "live",
    accountVerificationProvider: {
      paymentProviderCode: "bank",
      mode: "live",
      supportedMethods: ["name_check"],
    },
    financials: {
      wallet: { id: caseId, tier: "level_2", status: "active" },
      provider: { id: 1, code: "bank", active: true },
      provider_account_eligible: true,
      provider_verification: { id: caseId, status: "verified", level: "level_2" },
      wallet_limits: {
        max_balance_minor: 10000n,
        max_monthly_in_minor: 10000n,
        max_single_txn_minor: 1000n,
        requires_verified_rib: true,
      },
      account: {
        id: otherId,
        is_default: false,
        eligible_for_payout: true,
        verification: { id: caseId, status: "verified" },
      },
    },
  };
}

describe("onboarding checklist policies", () => {
  it("does not offer a draft-only registration correction after submission", () => {
    const profile = {
      type: "company" as const,
      status: "under_review" as const,
      legal_name: "Fixture",
      display_name: "Fixture",
      ice: null,
      rc_number: null,
      ae_number: null,
    };
    expect(getBusinessProfileStep(profile)).toEqual({
      key: "business_profile",
      status: "blocked",
      actions: [{ type: "contact_support" }],
    });
    expect(getBusinessProfileStep({ ...profile, status: "draft" })).toMatchObject({
      status: "action_required",
      actions: [{ type: "complete_profile", fields: ["rcNumber"] }],
    });
  });

  it("requires personal KYC only for the current owner", () => {
    expect(getPersonalVerificationStep({ ...personal(), verification: undefined })).toMatchObject({
      status: "not_started",
      actions: [{ type: "start_verification", kind: "kyc" }],
    });
    expect(getPersonalVerificationStep({ ...personal(), role: "admin" })).toMatchObject({
      status: "not_required",
      actions: [],
    });
  });

  it.each(["merchant_id", "subject_user_id"] as const)(
    "rejects a personal case with a foreign %s",
    (field) => {
      const input = personal();
      if (!input.verification) throw new Error("Missing case fixture");
      const verification = input.verification;
      expect(() =>
        getPersonalVerificationStep({
          ...input,
          verification: { ...verification, [field]: otherId },
        }),
      ).toThrowError(expect.objectContaining({ code: "not_found" }));
    },
  );

  it.each(["provider_code", "provider_environment"] as const)(
    "does not accept KYC from a different %s",
    (field) => {
      const input = personal();
      if (!input.verification) throw new Error("Missing case fixture");
      const verification = {
        ...input.verification,
        status: "verified" as const,
        [field]: field === "provider_code" ? "old" : "production",
      };
      expect(getPersonalVerificationStep({ ...input, verification })).toMatchObject({
        status: "not_started",
      });
    },
  );

  it("treats an exactly expired personal link as a renewal, never a continuation", () => {
    const input = personal();
    if (!input.verification) throw new Error("Missing case fixture");
    const verification = { ...input.verification, hosted_url_expires_at: now };
    expect(getPersonalVerificationStep({ ...input, verification })).toMatchObject({
      status: "action_required",
      actions: [{ type: "resubmit_verification", verificationId: caseId }],
    });
    expect(
      getPersonalVerificationStep({
        ...input,
        verification,
        provider: { ...provider, supportsLinkRenewal: () => false },
      }),
    ).toMatchObject({ status: "blocked", actions: [{ type: "contact_support" }] });
  });

  it("waits for an outstanding link renewal", () => {
    const input = personal();
    if (!input.verification) throw new Error("Missing case fixture");
    expect(
      getPersonalVerificationStep({
        ...input,
        verification: {
          ...input.verification,
          link_request_id: otherId,
          link_completed_request_id: null,
        },
      }),
    ).toMatchObject({ status: "in_progress", actions: [] });
  });

  it("offers KYB resubmission only for a confirmed public correction", () => {
    const input = business();
    if (!input.assessment) throw new Error("Missing assessment fixture");
    expect(getBusinessVerificationStep(input)).toMatchObject({
      status: "action_required",
      actions: [{ type: "resubmit_verification", verificationId: caseId }],
    });
    expect(
      getBusinessVerificationStep({
        ...input,
        assessment: {
          ...input.assessment,
          reasons: [{ messageKey: "kyb.verification_pending", fixable: false }],
        },
      }),
    ).toMatchObject({ status: "in_progress", actions: [] });
  });

  it("rejects an assessment bound to another case", () => {
    const input = business();
    if (!input.assessment) throw new Error("Missing assessment fixture");
    const assessment = input.assessment;
    expect(() =>
      getBusinessVerificationStep({
        ...input,
        assessment: { ...assessment, verificationId: otherId },
      }),
    ).toThrowError(expect.objectContaining({ code: "not_found" }));
  });

  it("does not invent a KYB correction from an expired link", () => {
    const input = business();
    if (!input.verification) throw new Error("Missing case fixture");
    expect(
      getBusinessVerificationStep({
        ...input,
        assessment: null,
        verification: { ...input.verification, status: "pending", hosted_url_expires_at: now },
      }),
    ).toMatchObject({ status: "blocked", actions: [{ type: "contact_support" }] });
  });

  it("uses eligible non-default accounts without a legacy default prerequisite", () => {
    expect(MerchantOnboardingStepSchema.parse(getPayoutAccountStep(financial()))).toMatchObject({
      status: "complete",
    });
  });

  it.each(["missing", "wrong_mode", "wrong_provider", "no_methods"])(
    "does not advertise bank verification with %s routing",
    (kind) => {
      const input = financial();
      const account = input.financials.account;
      if (!account) throw new Error("Missing account fixture");
      const routing = input.accountVerificationProvider;
      if (!routing) throw new Error("Missing routing fixture");
      const altered =
        kind === "missing"
          ? undefined
          : {
              ...routing,
              mode: kind === "wrong_mode" ? ("test" as const) : routing.mode,
              paymentProviderCode:
                kind === "wrong_provider" ? "other" : routing.paymentProviderCode,
              supportedMethods: kind === "no_methods" ? [] : routing.supportedMethods,
            };
      expect(
        getPayoutAccountStep({
          ...input,
          accountVerificationProvider: altered,
          financials: {
            ...input.financials,
            account: { ...account, eligible_for_payout: false, verification: undefined },
          },
        }),
      ).toMatchObject({ status: "blocked", actions: [{ type: "contact_support" }] });
    },
  );

  it("does not turn a pending bank request into another verification action", () => {
    const input = financial();
    if (!input.financials.account) throw new Error("Missing account fixture");
    const account = {
      ...input.financials.account,
      eligible_for_payout: false,
      verification: { id: caseId, status: "pending" as const },
    };
    expect(
      getPayoutAccountStep({ ...input, financials: { ...input.financials, account } }),
    ).toMatchObject({ status: "in_progress", actions: [] });
  });

  it("keeps live financial setup blocked until the merchant is approved", () => {
    expect(getPaymentSetupStep({ ...financial(), merchantStatus: "under_review" })).toMatchObject({
      status: "blocked",
    });
    expect(
      getPaymentSetupStep({ ...financial(), merchantStatus: "under_review", mode: "test" }),
    ).toMatchObject({ status: "complete" });
  });

  it("requires sufficient provider verification tier and valid limits", () => {
    const input = financial();
    expect(getPaymentSetupStep(input)).toMatchObject({ status: "complete" });
    expect(
      getPaymentSetupStep({
        ...input,
        financials: {
          ...input.financials,
          provider_verification: { id: caseId, status: "verified", level: "level_1" },
        },
      }),
    ).toMatchObject({ status: "blocked" });
    expect(
      getPaymentSetupStep({
        ...input,
        financials: { ...input.financials, wallet_limits: undefined },
      }),
    ).toMatchObject({ status: "blocked" });
  });

  it("does not add a bank-account prerequisite to existing payment acceptance", () => {
    const input = financial();
    expect(
      getPaymentSetupStep({ ...input, financials: { ...input.financials, account: undefined } }),
    ).toMatchObject({ status: "complete" });
  });
});
