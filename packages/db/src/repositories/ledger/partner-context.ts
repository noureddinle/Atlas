import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import type { LedgerAccount } from "../ledger-accounts/types.js";
import { LedgerPostingError } from "./errors.js";
import type { PreparedLedgerPosting } from "./fingerprint.js";

export async function assertLedgerPartnerContext(
  trx: Transaction<Database>,
  posting: PreparedLedgerPosting,
  accounts: readonly LedgerAccount[],
  wallets: readonly { held_by: number | null }[],
): Promise<void> {
  if (
    accounts.some((account) => account.type === "partner_safeguard" && account.acquirer_id === null)
  ) {
    throw new LedgerPostingError("legacy_safeguard_account");
  }
  if (
    accounts.some(
      (account) => account.type === "acquirer_receivable" && account.acquirer_id === null,
    )
  )
    throw new LedgerPostingError("legacy_receivable_account");
  const partners = [
    ...new Set(
      accounts.flatMap((account) => (account.acquirer_id === null ? [] : [account.acquirer_id])),
    ),
  ];
  if (partners.length === 0) return;
  const partner = partners[0];
  if (partners.length !== 1 || wallets.some((wallet) => wallet.held_by !== partner))
    throw new LedgerPostingError("partner_context_mismatch");
  // Business references were already locked by lockLedgerBusinessReferences.
  if (posting.payment_id !== null) {
    const payment = await trx
      .selectFrom("payments")
      .select("acquirer_id")
      .where("id", "=", posting.payment_id)
      .executeTakeFirst();
    if (!payment || payment.acquirer_id !== partner)
      throw new LedgerPostingError("partner_context_mismatch");
  }
  if (posting.payout_id !== null) {
    const payout = await trx
      .selectFrom("payouts")
      .select("acquirer_id")
      .where("id", "=", posting.payout_id)
      .executeTakeFirst();
    if (!payout || payout.acquirer_id !== partner)
      throw new LedgerPostingError("partner_context_mismatch");
  }
  if (posting.refund_id !== null) {
    const payment = await trx
      .selectFrom("refunds")
      .innerJoin("payments", "payments.id", "refunds.payment_id")
      .select("payments.acquirer_id")
      .where("refunds.id", "=", posting.refund_id)
      .executeTakeFirst();
    if (!payment || payment.acquirer_id !== partner)
      throw new LedgerPostingError("partner_context_mismatch");
  }
}
