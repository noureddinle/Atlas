import type { EventType } from "@atlas/contract";
import { appendOutboxEvent, type DatabaseTransaction, type Invoice } from "@atlas/db";
import { toInvoiceDto } from "./mappers.js";

export async function appendInvoiceEvent(
  trx: DatabaseTransaction,
  invoice: Invoice,
  type: Extract<EventType, `invoice.${string}`>,
): Promise<void> {
  await appendOutboxEvent(trx, {
    merchant_id: invoice.merchant_id,
    type,
    data: { invoice: toInvoiceDto(invoice) },
  });
}
