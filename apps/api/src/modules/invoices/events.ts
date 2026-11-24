import type { EventType, Invoice } from "@atlas/contract";
import { appendOutboxEvent, type DatabaseTransaction } from "@atlas/db";

type InvoiceEventType = Extract<EventType, `invoice.${string}`>;

export async function appendInvoiceEvent(
  trx: DatabaseTransaction,
  invoice: Invoice,
  type: InvoiceEventType,
): Promise<void> {
  await appendOutboxEvent(trx, {
    merchant_id: invoice.merchantId,
    type,
    data: { invoice },
  });
}
