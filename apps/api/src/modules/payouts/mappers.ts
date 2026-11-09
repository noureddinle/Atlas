import { type Payout as PayoutDto, PayoutSchema } from "@software/contract";
import type { Payout } from "@software/db";

export function toPayoutDto(payout: Payout): PayoutDto {
  return PayoutSchema.parse({
    id: payout.id,
    merchantId: payout.merchant_id,
    walletId: payout.wallet_id,
    bankAccountId: payout.bank_account_id,
    mode: payout.mode,
    status: payout.status,
    amountMinor: payout.amount_minor.toString(),
    feeMinor: payout.fee_minor.toString(),
    currency: payout.currency,
    requestedAt: payout.requested_at.toISOString(),
    paidAt: payout.paid_at?.toISOString() ?? null,
    updatedAt: payout.updated_at.toISOString(),
  });
}
