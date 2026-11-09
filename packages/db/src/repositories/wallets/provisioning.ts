import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { findEligibleDefaultBankAccountForPayout } from "../accounts/eligibility.js";
import { ensureWalletLedgerAccounts } from "../ledger-accounts/provisioning.js";
import { lockActiveMerchantPaymentProviderAccount } from "../merchant-payment-provider-accounts/queries.js";
import { findLatestMerchantVerification } from "../verifications/identity/queries.js";
import { walletColumns } from "./columns.js";
import { WalletLimitConfigurationError, WalletPaymentProviderConflictError } from "./errors.js";
import { findWalletTierLimits } from "./limits.js";
import { findWalletByScope } from "./queries.js";
import type { ProvisionedWallet, ProvisionWalletInput } from "./types.js";

// Services authorize the actor and append the audit in this transaction.
// Provisioning allocates accounts, never funds or an empty ledger transaction.
export async function provisionWallet(
  trx: Transaction<Database>,
  input: ProvisionWalletInput,
): Promise<ProvisionedWallet | undefined> {
  if (input.currency !== "MAD")
    throw new RangeError("Wallet provisioning currently supports MAD only");
  if (!(await lockActiveMerchantPaymentProviderAccount(trx, input))) return undefined;

  const existing = await findWalletByScope(trx, input);
  if (existing) {
    if (existing.payment_provider_id !== input.payment_provider_id)
      throw new WalletPaymentProviderConflictError();
    return {
      wallet: existing,
      accounts: await ensureWalletLedgerAccounts(trx, existing),
      created: false,
    };
  }

  const verification = await findLatestMerchantVerification(trx, input);
  if (!verification || verification.status !== "verified" || verification.level === null)
    return undefined;
  const limits = await findWalletTierLimits(trx, verification.level);
  if (
    !limits ||
    limits.max_balance_minor <= 0n ||
    limits.max_monthly_in_minor <= 0n ||
    limits.max_single_txn_minor <= 0n
  ) {
    throw new WalletLimitConfigurationError();
  }
  if (limits.requires_verified_rib && !(await findEligibleDefaultBankAccountForPayout(trx, input)))
    return undefined;

  const wallet = await trx
    .insertInto("wallets")
    .values({
      merchant_id: input.merchant_id,
      mode: input.mode,
      currency: input.currency,
      payment_provider_id: input.payment_provider_id,
      tier: verification.level,
      status: "active",
      frozen_reason: null,
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .returning(walletColumns)
    .executeTakeFirstOrThrow();
  return {
    wallet,
    accounts: await ensureWalletLedgerAccounts(trx, wallet),
    created: true,
    verification_id: verification.id,
  };
}
