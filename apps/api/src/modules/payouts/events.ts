import type { Payout } from "@atlas/contract";
import { appendOutboxEvent, type DatabaseTransaction } from "@atlas/db";

export async function appendPayoutEvent(trx: DatabaseTransaction, payout: Payout): Promise<void> {
  await appendOutboxEvent(trx, {
    merchant_id: payout.merchantId,
    mode: payout.mode,
    type: `payout.${payout.status}`,
    data: { payout },
  });
}
