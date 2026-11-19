import type { DatabaseTransaction, Payment } from "@atlas/db";
import { appendOutboxEvent } from "@atlas/db";
import { toPaymentDto } from "./mappers.js";

export async function appendPaymentEvent(
  trx: DatabaseTransaction,
  payment: Payment,
): Promise<void> {
  await appendOutboxEvent(trx, {
    merchant_id: payment.merchant_id,
    mode: payment.mode,
    type: `payment.${payment.status}`,
    data: { payment: toPaymentDto(payment) },
  });
}
