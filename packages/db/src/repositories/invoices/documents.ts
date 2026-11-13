import { MerchantTaxProfileSchema } from "@software/contract";
import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { findMerchantById } from "../merchants/queries.js";
import { billingAuditContext } from "../shared/billing.js";
import { activateSubscriptionFromInvoice } from "./activation.js";
import { invoiceColumns } from "./columns.js";
import { auditInvoice, lockInvoiceContext, publicInvoice } from "./context.js";
import { InvoiceError } from "./errors.js";
import { assertSubscriptionInvoiceItems } from "./items.js";
import { listInvoiceItems } from "./queries.js";
import { applyInvoiceTaxPlan } from "./tax-snapshots.js";
import { buildInvoiceTaxPlan } from "./taxes.js";
import type { Invoice, InvoiceDocumentInput, InvoicePrivate } from "./types.js";

function setStatus(
  trx: Transaction<Database>,
  invoice: InvoicePrivate,
  status: "open" | "void" | "uncollectible",
) {
  return trx
    .updateTable("invoices")
    .set({ status })
    .where("id", "=", invoice.id)
    .where("merchant_id", "=", invoice.merchant_id)
    .where("mode", "=", invoice.mode)
    .returning(invoiceColumns)
    .executeTakeFirstOrThrow();
}

export async function finalizeInvoice(
  trx: Transaction<Database>,
  input: InvoiceDocumentInput,
): Promise<Invoice> {
  billingAuditContext(input);
  let current = await lockInvoiceContext(trx, input, true);
  if (current.issued_at !== null && current.status !== "void") {
    if (current.status === "paid" && current.subscription_id !== null) {
      await activateSubscriptionFromInvoice(trx, input);
    }

    return publicInvoice(current);
  }
  if (
    current.status !== "draft" ||
    current.number === null ||
    current.billing_details_encrypted === null
  )
    throw new InvoiceError("invoice_not_issuable");
  const items = await listInvoiceItems(trx, { ...input, invoice_id: current.id });
  if (items.length === 0) throw new InvoiceError("invoice_not_issuable");
  assertSubscriptionInvoiceItems(current, items);
  if (current.tax_calculation === "rates") {
    const merchant = await findMerchantById(trx, current.merchant_id);
    if (!merchant) throw new InvoiceError("merchant_not_found");
    if (merchant.vat_status === "unknown") throw new InvoiceError("vat_status_unknown");
    const profile = MerchantTaxProfileSchema.parse({
      identifiantFiscal: merchant.identifiant_fiscal,
      vatStatus: merchant.vat_status,
      vatExemptionReason: merchant.vat_exemption_reason,
      vatExemptionReference: merchant.vat_exemption_reference,
    });
    const supplied = MerchantTaxProfileSchema.safeParse(input.issuer_tax_profile);
    if (
      !supplied.success ||
      (Object.keys(profile) as (keyof typeof profile)[]).some(
        (field) => supplied.data[field] !== profile[field],
      )
    ) {
      throw new InvoiceError("billing_snapshot_mismatch");
    }
    const plan = await buildInvoiceTaxPlan(trx, current, items, {}, current);
    current = await applyInvoiceTaxPlan(trx, current, plan);
  }
  if (current.due_at !== null) {
    const clock = await sql<{ now: Date }>`SELECT clock_timestamp() AS now`.execute(trx);
    if (current.due_at < (clock.rows[0]?.now ?? new Date()))
      throw new InvoiceError("invalid_due_date");
  }
  const invoice = await setStatus(trx, current, "open");
  await auditInvoice(trx, invoice, "invoice.issued", input);
  if (invoice.status === "paid") {
    await auditInvoice(trx, invoice, "invoice.paid", input);

    if (invoice.subscription_id !== null) {
      await activateSubscriptionFromInvoice(trx, input);
    }
  }
  return invoice;
}

export async function voidInvoice(
  trx: Transaction<Database>,
  input: InvoiceDocumentInput,
): Promise<Invoice> {
  billingAuditContext(input);
  const current = await lockInvoiceContext(trx, input);
  if (current.status === "void") return publicInvoice(current);
  if (!["draft", "open", "uncollectible"].includes(current.status))
    throw new InvoiceError("invoice_not_voidable");
  const receipt = await trx
    .selectFrom("invoice_payments")
    .select("id")
    .where("invoice_id", "=", current.id)
    .executeTakeFirst();
  if (receipt) throw new InvoiceError("invoice_not_voidable");
  if (await hasUnsettledInvoicePayment(trx, input)) throw new InvoiceError("payment_in_progress");
  const invoice = await setStatus(trx, current, "void");
  await auditInvoice(trx, invoice, "invoice.voided", input);
  return invoice;
}

export async function markInvoiceUncollectible(
  trx: Transaction<Database>,
  input: InvoiceDocumentInput,
): Promise<Invoice> {
  billingAuditContext(input);
  const current = await lockInvoiceContext(trx, input);
  if (current.status === "uncollectible") return publicInvoice(current);
  if (current.status !== "open") throw new InvoiceError("invoice_not_collectible");
  const invoice = await setStatus(trx, current, "uncollectible");
  await auditInvoice(trx, invoice, "invoice.uncollectible", input);
  return invoice;
}

import { hasUnsettledInvoicePayment } from "./collection.js";
