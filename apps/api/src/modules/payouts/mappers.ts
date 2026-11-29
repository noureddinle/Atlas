import { type Payout as PayoutDto, PayoutSchema } from "@atlas/contract";
import type { Payout } from "@atlas/db";

export function toPayoutDto(payout: Payout): PayoutDto {
  return PayoutSchema.parse({
    id: payout.id,
    merchantId: payout.merchant_id,
    // A NULL source pot is the wallet's Main account, whose account id is the wallet id.
    sourceAccountId: payout.source_pot_id ?? payout.wallet_id,
    recipientId: payout.recipient_id,
    status: payout.status,
    amountMinor: payout.amount_minor.toString(),
    feeMinor: payout.fee_minor.toString(),
    currency: payout.currency,
    requestedAt: payout.requested_at.toISOString(),
    paidAt: payout.paid_at?.toISOString() ?? null,
    updatedAt: payout.updated_at.toISOString(),
  });
}
