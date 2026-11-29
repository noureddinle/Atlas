import { PayoutSchema } from "@atlas/contract";
import {
  appendOutboxEvent,
  type DatabaseTransaction,
  type Payout,
  type PayoutReturn,
} from "@atlas/db";

export async function appendPayoutEvent(
  trx: DatabaseTransaction,
  payout: Payout,
  payoutReturn: PayoutReturn | null = null,
): Promise<void> {
  if (
    payoutReturn !== null &&
    (payoutReturn.payout_id !== payout.id ||
      payoutReturn.merchant_id !== payout.merchant_id ||
      payoutReturn.wallet_id !== payout.wallet_id ||
      payoutReturn.payment_provider_id !== payout.payment_provider_id ||
      payoutReturn.currency !== payout.currency)
  ) {
    throw new Error("Payout return does not match its payout");
  }

  await appendOutboxEvent(trx, {
    merchant_id: payout.merchant_id,
    type: payoutReturn === null ? `payout.${payout.status}` : "payout.returned",
    data: {
      payout: PayoutSchema.parse({
        id: payout.id,
        merchantId: payout.merchant_id,
        sourceAccountId: payout.source_pot_id ?? payout.wallet_id,
        recipientId: payout.recipient_id,
        status: payout.status,
        amountMinor: payout.amount_minor.toString(),
        feeMinor: payout.fee_minor.toString(),
        currency: payout.currency,
        requestedAt: payout.requested_at.toISOString(),
        paidAt: payout.paid_at?.toISOString() ?? null,
        updatedAt: payout.updated_at.toISOString(),
        return:
          payoutReturn === null
            ? null
            : {
                amountMinor: payoutReturn.amount_minor.toString(),
                creditedAccountId:
                  payoutReturn.credited_pot_id ?? payoutReturn.wallet_id,
                reasonCode: payoutReturn.reason_code,
                returnedAt: payoutReturn.returned_at.toISOString(),
              },
      }),
    },
  });
}