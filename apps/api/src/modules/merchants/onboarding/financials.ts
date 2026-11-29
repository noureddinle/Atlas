import type { MerchantOnboardingStep, MerchantStatus, VerificationLevel } from "@atlas/contract";
import type { MerchantOnboardingFinancialContext } from "@atlas/db";

export interface FinancialOnboardingContext {
  readonly merchantStatus: MerchantStatus;
  readonly financials: MerchantOnboardingFinancialContext;
}

const tierRank = {
  level_1: 1,
  level_2: 2,
  level_3: 3,
} as const satisfies Record<VerificationLevel, number>;

function financialStep(
  key: "payout_account" | "payment_setup",
  status: MerchantOnboardingStep["status"],
  actions: MerchantOnboardingStep["actions"] = [],
): MerchantOnboardingStep {
  return { key, status, actions };
}

/** Payouts need an active recipient: added, then explicitly confirmed. */
export function getPayoutAccountStep({
  merchantStatus,
  financials,
}: FinancialOnboardingContext): MerchantOnboardingStep {
  const { recipient } = financials;

  if (merchantStatus === "suspended" || merchantStatus === "rejected") {
    return financialStep("payout_account", "blocked", [{ type: "contact_support" }]);
  }
  if (!recipient) {
    return financialStep("payout_account", "action_required", [{ type: "add_recipient" }]);
  }
  if (merchantStatus !== "approved") {
    return financialStep("payout_account", "blocked");
  }
  if (recipient.status === "active") return financialStep("payout_account", "complete");

  return financialStep("payout_account", "action_required", [
    { type: "confirm_recipient", recipientId: recipient.id },
  ]);
}

export function getPaymentSetupStep({
  merchantStatus,
  financials,
}: FinancialOnboardingContext): MerchantOnboardingStep {
  if (merchantStatus === "suspended" || merchantStatus === "rejected") {
    return financialStep("payment_setup", "blocked", [{ type: "contact_support" }]);
  }
  if (merchantStatus !== "approved") {
    return financialStep("payment_setup", "blocked");
  }

  const { wallet, provider, provider_account_eligible: providerAccountEligible } = financials;
  const verification = financials.provider_verification;
  const limits = financials.wallet_limits;

  if (
    wallet?.status !== "active" ||
    !provider?.active ||
    !providerAccountEligible ||
    !limits ||
    limits.max_single_txn_minor <= 0n
  ) {
    return financialStep("payment_setup", "blocked", [{ type: "contact_support" }]);
  }
  if (verification?.status === "pending") {
    return financialStep("payment_setup", "in_progress");
  }
  if (
    verification?.status !== "verified" ||
    verification.level === null ||
    tierRank[verification.level] < tierRank[wallet.tier]
  ) {
    return financialStep("payment_setup", "blocked", [{ type: "contact_support" }]);
  }

  return financialStep("payment_setup", "complete");
}
