import { RefundSchema } from "@software/contract";
import {
  appendOutboxEvent,
  type DatabaseTransaction,
  type Refund,
  RefundError,
} from "@software/db";

export async function appendRefundEvent(trx: DatabaseTransaction, refund: Refund): Promise<void> {
  if (refund.merchant_id === null || refund.mode === null || refund.currency === null) {
    throw new RefundError("legacy_metadata_missing");
  }
  if (refund.status === "processing") {
    throw new RefundError("not_confirmable");
  }
  await appendOutboxEvent(trx, {
    merchant_id: refund.merchant_id,
    mode: refund.mode,
    type: `refund.${refund.status}`,
    data: {
      refund: RefundSchema.parse({
        id: refund.id,
        merchantId: refund.merchant_id,
        paymentId: refund.payment_id,
        mode: refund.mode,
        status: refund.status,
        amountMinor: refund.amount_minor.toString(),
        currency: refund.currency,
        createdAt: refund.created_at.toISOString(),
        updatedAt: refund.updated_at.toISOString(),
      }),
    },
  });
}
