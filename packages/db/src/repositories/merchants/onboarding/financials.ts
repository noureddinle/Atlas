import type { DatabaseTransaction } from "../../../client/types.js";
import { findPreferredEligibleAccountForPayout } from "../../accounts/eligibility.js";
import { findPaymentProviderById } from "../../payment-providers/queries.js";
import { findActiveProviderAccount } from "../../provider-accounts/queries.js";
import { findLatestAccountVerification } from "../../verifications/accounts/queries.js";
import { findLatestMerchantVerification } from "../../verifications/identity/queries.js";
import { findWalletTierLimits } from "../../wallets/limits.js";
import { findWalletByScope } from "../../wallets/queries.js";
import type { WalletScope } from "../../wallets/types.js";

export async function findMerchantOnboardingFinancialContext(
  trx: DatabaseTransaction,
  scope: WalletScope,
) {
  const walletScope = { ...scope };
  const [wallet, candidateAccount] = await Promise.all([
    findWalletByScope(trx, walletScope),
    trx
      .selectFrom("accounts")
      .select(["id", "is_default"])
      .where("merchant_id", "=", walletScope.merchant_id)
      .where("disabled_at", "is", null)
      .orderBy("is_default", "desc")
      .orderBy("created_at", "desc")
      .orderBy("id", "desc")
      .limit(1)
      .executeTakeFirst(),
  ]);

  const providerScope =
    wallet && wallet.payment_provider_id !== null
      ? {
          merchant_id: walletScope.merchant_id,
          mode: walletScope.mode,
          payment_provider_id: wallet.payment_provider_id,
        }
      : undefined;

  const [provider, providerAccount, verification, eligibleAccount, limits] = await Promise.all([
    providerScope ? findPaymentProviderById(trx, providerScope.payment_provider_id) : undefined,
    providerScope ? findActiveProviderAccount(trx, providerScope) : undefined,
    providerScope ? findLatestMerchantVerification(trx, providerScope) : undefined,
    providerScope ? findPreferredEligibleAccountForPayout(trx, providerScope) : undefined,
    wallet ? findWalletTierLimits(trx, wallet.tier) : undefined,
  ]);

  const account = eligibleAccount ?? candidateAccount;
  const accountVerification =
    providerScope && account
      ? await findLatestAccountVerification(trx, {
          ...providerScope,
          account_id: account.id,
        })
      : undefined;

  return {
    wallet: wallet && { id: wallet.id, status: wallet.status, tier: wallet.tier },
    provider: provider && { id: provider.id, code: provider.code, active: provider.active },
    provider_account_eligible: providerAccount !== undefined,
    provider_verification: verification && {
      id: verification.id,
      status: verification.status,
      level: verification.level,
    },
    wallet_limits: limits && {
      max_balance_minor: limits.max_balance_minor,
      max_monthly_in_minor: limits.max_monthly_in_minor,
      max_single_txn_minor: limits.max_single_txn_minor,
      requires_verified_rib: limits.requires_verified_rib,
    },
    account: account && {
      id: account.id,
      is_default: account.is_default,
      eligible_for_payout: eligibleAccount !== undefined,
      verification: accountVerification && {
        id: accountVerification.id,
        status: accountVerification.status,
      },
    },
  };
}

export type MerchantOnboardingFinancialContext = Awaited<
  ReturnType<typeof findMerchantOnboardingFinancialContext>
>;