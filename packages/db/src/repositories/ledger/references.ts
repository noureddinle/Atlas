import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { LedgerPostingError } from "./errors.js";
import type { PreparedLedgerPosting } from "./fingerprint.js";

export async function lockLedgerBusinessReferences(
  trx: Transaction<Database>,
  posting: PreparedLedgerPosting,
): Promise<void> {
  if (posting.payment_id !== null) {
    const payment = await trx
      .selectFrom("payments")
      .select("id")
      .where("id", "=", posting.payment_id)
      .where("merchant_id", "=", posting.merchant_id)
      .forShare()
      .executeTakeFirst();
    if (!payment) throw new LedgerPostingError("business_reference_mismatch");
  }
  if (posting.refund_id !== null) {
    let query = trx
      .selectFrom("refunds")
      .innerJoin("payments", "payments.id", "refunds.payment_id")
      .select("refunds.id")
      .where("refunds.id", "=", posting.refund_id)
      .where("payments.merchant_id", "=", posting.merchant_id);
    if (posting.payment_id !== null)
      query = query.where("refunds.payment_id", "=", posting.payment_id);
    if (!(await query.forShare(["refunds", "payments"]).executeTakeFirst())) {
      throw new LedgerPostingError("business_reference_mismatch");
    }
  }
  if (posting.payout_id !== null) {
    const payout = await trx
      .selectFrom("payouts")
      .select("id")
      .where("id", "=", posting.payout_id)
      .where("merchant_id", "=", posting.merchant_id)
      .forShare()
      .executeTakeFirst();
    if (!payout) throw new LedgerPostingError("business_reference_mismatch");
  }
  if (posting.pot_transfer_id !== null) {
    const transfer = await trx
      .selectFrom("pot_transfers")
      .select("id")
      .where("id", "=", posting.pot_transfer_id)
      .where("merchant_id", "=", posting.merchant_id)
      .forShare()
      .executeTakeFirst();
    if (!transfer) {
      throw new LedgerPostingError("business_reference_mismatch");
    }
  }
}
