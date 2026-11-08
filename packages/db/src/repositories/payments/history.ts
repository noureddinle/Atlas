import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import type { Payment, PaymentOutcomeSource } from "./types.js";

// Technical status history only. Raw gateway payloads never enter this JSON.
export async function appendPaymentRequestEvent(
  trx: Transaction<Database>,
  payment: Payment,
  from: "created" | null,
): Promise<void> {
  await trx
    .insertInto("payment_events")
    .values({
      payment_id: payment.id,
      payment_version: payment.version,
      from_status: from,
      to_status: payment.status,
      source: "api",
      data: {},
    })
    .execute();
}

export async function appendPaymentOutcomeEvent(
  trx: Transaction<Database>,
  payment: Payment,
  source: PaymentOutcomeSource,
): Promise<void> {
  await trx
    .insertInto("payment_events")
    .values({
      payment_id: payment.id,
      payment_version: payment.version,
      from_status: "pending",
      to_status: payment.status,
      source,
      data: {},
    })
    .execute();
}
