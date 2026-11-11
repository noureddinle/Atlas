import type { Payout } from "@software/contract";
import { appendOutboxEvent, type DatabaseTransaction } from "@software/db";

export async function appendPayoutEvent(trx: DatabaseTransaction, payout: Payout): Promise<void> {
  await appendOutboxEvent(trx, {
    merchant_id: payout.merchantId,
    mode: payout.mode,
    type: `payout.${payout.status}`,
    data: { payout },
  });
}
