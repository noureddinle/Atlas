import { type Refund as RefundDto, RefundSchema } from "@software/contract";
import type { Refund, RefundScope } from "@software/db";

export function toRefundDto(refund: Refund, owner: RefundScope & { currency: string }): RefundDto {
  return RefundSchema.parse({
    id: refund.id,
    merchantId: owner.merchant_id,
    paymentId: refund.payment_id,
    mode: owner.mode,
    status: refund.status,
    amountMinor: refund.amount_minor.toString(),
    currency: owner.currency,
    createdAt: refund.created_at.toISOString(),
    updatedAt: refund.updated_at.toISOString(),
  });
}
