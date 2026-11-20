import type {
  EnvironmentMode,
  MerchantOnboardingStep,
  MerchantStatus,
  VerificationLevel,
} from "@atlas/contract";
import type { MerchantOnboardingFinancialContext } from "@atlas/db";
import type { AccountVerificationGateway } from "@atlas/gateways";

export interface FinancialOnboardingContext {
  readonly merchantStatus: MerchantStatus;
  readonly mode: EnvironmentMode;
  readonly financials: MerchantOnboardingFinancialContext;
  readonly accountVerificationProvider:
    | Pick<AccountVerificationGateway, "paymentProviderCode" | "mode" | "supportedMethods">
    | undefined;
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

export function getPayoutAccountStep({
  merchantStatus,
  mode,
  financials,
  accountVerificationProvider: routing,
}: FinancialOnboardingContext): MerchantOnboardingStep {
  const { account, provider, provider_account_eligible: providerAccountEligible } = financials;

  if (merchantStatus === "suspended" || merchantStatus === "rejected") {
    return financialStep("payout_account", "blocked", [{ type: "contact_support" }]);
  }
  if (!account) {
    return financialStep("payout_account", "action_required", [{ type: "add_account" }]);
  }
  if (mode === "live" && merchantStatus !== "approved") {
    return financialStep("payout_account", "blocked");
  }
  if (account.eligible_for_payout) return financialStep("payout_account", "complete");
  if (account.verification?.status === "pending") {
    return financialStep("payout_account", "in_progress");
  }

  if (
    !provider?.active ||
    !providerAccountEligible ||
    !routing ||
    routing.mode !== mode ||
    routing.paymentProviderCode !== provider.code ||
    routing.supportedMethods.length === 0 ||
    account.verification?.status === "verified"
  ) {
    return financialStep("payout_account", "blocked", [{ type: "contact_support" }]);
  }

  return financialStep("payout_account", "action_required", [
    { type: "verify_account", accountId: account.id, paymentProviderCode: provider.code },
  ]);
}

export function getPaymentSetupStep({
  merchantStatus,
  mode,
  financials,
}: FinancialOnboardingContext): MerchantOnboardingStep {
  if (merchantStatus === "suspended" || merchantStatus === "rejected") {
    return financialStep("payment_setup", "blocked", [{ type: "contact_support" }]);
  }
  if (mode === "live" && merchantStatus !== "approved") {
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
