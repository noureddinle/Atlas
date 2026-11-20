import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { billingAuditContext, billingUuid } from "../shared/billing.js";
import { activateSubscriptionFromInvoice } from "./activation.js";
import { invoicePaymentColumns } from "./columns.js";
import { auditInvoice, lockInvoiceContext, publicInvoice } from "./context.js";
import { InvoiceError } from "./errors.js";
import { findInvoiceById } from "./queries.js";
import type { InvoicePaymentResult, RecordInvoicePaymentInput } from "./types.js";

/** Records an existing authenticated capture. It never changes the payment or posts ledger entries. */
export async function recordInvoicePayment(
  trx: Transaction<Database>,
  input: RecordInvoicePaymentInput,
): Promise<InvoicePaymentResult> {
  billingAuditContext(input);
  const paymentId = billingUuid(input.payment_id);
  const invoice = await lockInvoiceContext(trx, input);
  if (invoice.issued_at === null) throw new InvoiceError("payment_not_eligible");
  const previous = await trx
    .selectFrom("invoice_payments")
    .select(invoicePaymentColumns)
    .where("payment_id", "=", paymentId)
    .executeTakeFirst();
  if (previous) {
    if (
      previous.invoice_id !== invoice.id ||
      previous.merchant_id !== invoice.merchant_id ||
      previous.mode !== invoice.mode ||
      previous.currency !== invoice.currency
    )
      throw new InvoiceError("payment_conflict");
    if (invoice.status === "paid" && invoice.subscription_id !== null) {
      await activateSubscriptionFromInvoice(trx, input);
    }

    return {
      invoice: publicInvoice(invoice),
      payment: previous,
      replayed: true,
    };
  }
  const payment = await trx
    .selectFrom("payments")
    .select([
      "id",
      "invoice_id",
      "customer_id",
      "currency",
      "amount_minor",
      "amount_refunded_minor",
      "status",
      "request_hash",
      "capture_transaction_id",
      "succeeded_at",
    ])
    .where("merchant_id", "=", invoice.merchant_id)
    .where("mode", "=", invoice.mode)
    .where("id", "=", paymentId)
    .forUpdate()
    .executeTakeFirst();
  if (
    !payment ||
    payment.invoice_id !== invoice.id ||
    payment.customer_id !== invoice.customer_id ||
    payment.currency !== invoice.currency ||
    payment.status !== "succeeded" ||
    payment.amount_refunded_minor !== 0n ||
    payment.request_hash === null ||
    payment.capture_transaction_id === null ||
    payment.succeeded_at === null
  )
    throw new InvoiceError("payment_not_eligible");
  const receipt = await trx
    .insertInto("invoice_payments")
    .values({
      invoice_id: invoice.id,
      payment_id: payment.id,
      merchant_id: invoice.merchant_id,
      mode: invoice.mode,
      currency: invoice.currency,
      amount_minor: payment.amount_minor,
    })
    .returning(invoicePaymentColumns)
    .executeTakeFirstOrThrow();
  const updated = await findInvoiceById(trx, { ...input, invoice_id: invoice.id });
  if (!updated) throw new InvoiceError("invoice_not_found");
  await auditInvoice(trx, updated, "invoice.payment_recorded", input);
  if (invoice.status !== "paid" && updated.status === "paid")
    await auditInvoice(trx, updated, "invoice.paid", input);
  if (updated.status === "paid" && updated.subscription_id !== null) {
    await activateSubscriptionFromInvoice(trx, input);
  }

  return {
    invoice: updated,
    payment: receipt,
    replayed: false,
  };
}
