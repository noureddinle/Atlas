import type { DatabaseTransaction } from "../../../client/types.js";
import { findPaymentProviderById } from "../../payment-providers/queries.js";
import { findActiveProviderAccount } from "../../provider-accounts/queries.js";
import { findLatestMerchantVerification } from "../../verifications/identity/queries.js";
import { findWalletTierLimits } from "../../wallets/limits.js";
import { findWalletByScope } from "../../wallets/queries.js";
import type { WalletScope } from "../../wallets/types.js";

export async function findMerchantOnboardingFinancialContext(
  trx: DatabaseTransaction,
  scope: WalletScope,
) {
  const walletScope = { ...scope };
  const [wallet, recipient] = await Promise.all([
    findWalletByScope(trx, walletScope),
    // Prefer an active recipient; otherwise the newest one awaiting confirmation.
    trx
      .selectFrom("recipients")
      .select(["id", "recipient_status"])
      .where("merchant_id", "=", walletScope.merchant_id)
      .where("recipient_status", "in", ["active", "pending_confirmation"])
      .orderBy("recipient_status", "desc")
      .orderBy("created_at", "desc")
      .orderBy("id", "desc")
      .limit(1)
      .executeTakeFirst(),
  ]);

  const providerScope =
    wallet && wallet.payment_provider_id !== null
      ? {
          merchant_id: walletScope.merchant_id,
          payment_provider_id: wallet.payment_provider_id,
        }
      : undefined;

  const [provider, providerAccount, verification, limits] = await Promise.all([
    providerScope ? findPaymentProviderById(trx, providerScope.payment_provider_id) : undefined,
    providerScope ? findActiveProviderAccount(trx, providerScope) : undefined,
    providerScope ? findLatestMerchantVerification(trx, providerScope) : undefined,
    wallet ? findWalletTierLimits(trx, wallet.tier) : undefined,
  ]);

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
    recipient: recipient && { id: recipient.id, status: recipient.recipient_status },
  };
}

export type MerchantOnboardingFinancialContext = Awaited<
  ReturnType<typeof findMerchantOnboardingFinancialContext>
>;
