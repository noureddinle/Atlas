import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { ensureWalletLedgerAccounts } from "../ledger-accounts/provisioning.js";
import { lockActiveProviderAccount } from "../provider-accounts/queries.js";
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
  if (!(await lockActiveProviderAccount(trx, input))) return undefined;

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
  if (verification?.status !== "verified" || verification.level === null) return undefined;
  const limits = await findWalletTierLimits(trx, verification.level);
  if (
    !limits ||
    limits.max_balance_minor <= 0n ||
    limits.max_monthly_in_minor <= 0n ||
    limits.max_single_txn_minor <= 0n
  ) {
    throw new WalletLimitConfigurationError();
  }
  // Tiers requiring a verified RIB need a confirmed, active recipient.
  if (limits.requires_verified_rib) {
    const recipient = await trx
      .selectFrom("recipients")
      .select("id")
      .where("merchant_id", "=", input.merchant_id)
      .where("recipient_status", "=", "active")
      .limit(1)
      .executeTakeFirst();
    if (!recipient) return undefined;
  }

  const wallet = await trx
    .insertInto("wallets")
    .values({
      merchant_id: input.merchant_id,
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
