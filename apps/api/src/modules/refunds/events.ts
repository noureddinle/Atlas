import type { Refund } from "@atlas/contract";
import { appendOutboxEvent, type DatabaseTransaction } from "@atlas/db";
import { AppError } from "@atlas/shared";

export async function appendRefundEvent(trx: DatabaseTransaction, refund: Refund): Promise<void> {
  if (refund.status === "processing") {
    throw new AppError("service_unavailable", "Refund event publication is unavailable.");
  }
  await appendOutboxEvent(trx, {
    merchant_id: refund.merchantId,
    mode: refund.mode,
    type: `refund.${refund.status}`,
    data: { refund },
  });
}
