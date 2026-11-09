import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import type { LedgerAccount } from "../ledger-accounts/types.js";
import { LedgerPostingError } from "./errors.js";
import type { PreparedLedgerPosting } from "./fingerprint.js";

export async function assertLedgerPaymentProviderContext(
  trx: Transaction<Database>,
  posting: PreparedLedgerPosting,
  accounts: readonly LedgerAccount[],
  wallets: readonly { payment_provider_id: number | null }[],
): Promise<void> {
  if (
    accounts.some(
      (account) => account.type === "safeguarding_asset" && account.payment_provider_id === null,
    )
  ) {
    throw new LedgerPostingError("legacy_safeguard_account");
  }
  if (
    accounts.some(
      (account) =>
        account.type === "payment_provider_receivable" && account.payment_provider_id === null,
    )
  )
    throw new LedgerPostingError("legacy_receivable_account");
  const paymentProviders = [
    ...new Set(
      accounts.flatMap((account) =>
        account.payment_provider_id === null ? [] : [account.payment_provider_id],
      ),
    ),
  ];
  if (paymentProviders.length === 0) return;
  const paymentProvider = paymentProviders[0];
  if (
    paymentProviders.length !== 1 ||
    wallets.some((wallet) => wallet.payment_provider_id !== paymentProvider)
  )
    throw new LedgerPostingError("payment_provider_context_mismatch");
  // Business references were already locked by lockLedgerBusinessReferences.
  if (posting.payment_id !== null) {
    const payment = await trx
      .selectFrom("payments")
      .select("payment_provider_id")
      .where("id", "=", posting.payment_id)
      .executeTakeFirst();
    if (!payment || payment.payment_provider_id !== paymentProvider)
      throw new LedgerPostingError("payment_provider_context_mismatch");
  }
  if (posting.payout_id !== null) {
    const payout = await trx
      .selectFrom("payouts")
      .select("payment_provider_id")
      .where("id", "=", posting.payout_id)
      .executeTakeFirst();
    if (!payout || payout.payment_provider_id !== paymentProvider)
      throw new LedgerPostingError("payment_provider_context_mismatch");
  }
  if (posting.refund_id !== null) {
    const payment = await trx
      .selectFrom("refunds")
      .innerJoin("payments", "payments.id", "refunds.payment_id")
      .select("payments.payment_provider_id")
      .where("refunds.id", "=", posting.refund_id)
      .executeTakeFirst();
    if (!payment || payment.payment_provider_id !== paymentProvider)
      throw new LedgerPostingError("payment_provider_context_mismatch");
  }
}
