import { PayoutSchema } from "@atlas/contract";
import type { DatabaseTransaction, Payout } from "@atlas/db";
import { appendOutboxEvent } from "@atlas/db";

export async function appendPayoutEvent(trx: DatabaseTransaction, payout: Payout): Promise<void> {
  await appendOutboxEvent(trx, {
    merchant_id: payout.merchant_id,
    mode: payout.mode,
    type: `payout.${payout.status}`,
    data: {
      payout: PayoutSchema.parse({
        id: payout.id,
        merchantId: payout.merchant_id,
        walletId: payout.wallet_id,
        accountId: payout.account_id,
        mode: payout.mode,
        status: payout.status,
        amountMinor: payout.amount_minor.toString(),
        feeMinor: payout.fee_minor.toString(),
        currency: payout.currency,
        requestedAt: payout.requested_at.toISOString(),
        paidAt: payout.paid_at?.toISOString() ?? null,
        updatedAt: payout.updated_at.toISOString(),
      }),
    },
  });
}
