import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import {
  assertBillingMetadata,
  billingAuditContext,
  billingCurrency,
  billingScope,
  billingUuid,
  MAX_BILLING_AMOUNT,
} from "../shared/billing.js";
import { invoiceColumns, invoicePrivateColumns } from "./columns.js";
import {
  auditInvoice,
  lockInvoiceContext,
  lockInvoiceMerchant,
  publicInvoice,
  requireDraft,
  requireInvoiceCustomer,
} from "./context.js";
import { InvoiceError } from "./errors.js";
import {
  assertSubscriptionInvoiceItems,
  insertInvoiceItems,
  invoiceSubtotal,
  prepareInvoiceItems,
} from "./items.js";
import type {
  CreateInvoiceInput,
  Invoice,
  UpdateInvoiceDraftInput,
  UpdateInvoiceMetadataInput,
} from "./types.js";
import { normalizeInvoiceDraftFields } from "./validation.js";

/** Internal insertion after the caller has locked the merchant and optional subscription. */
export async function insertInvoiceDraft(
  trx: Transaction<Database>,
  input: CreateInvoiceInput,
  subscriptionId?: string,
): Promise<Invoice> {
  const scope = billingScope(input);
  const fields = normalizeInvoiceDraftFields(input);
  const id = billingUuid(input.id);
  const customerId = billingUuid(input.customer_id);
  const currency = billingCurrency(input.currency);
  billingAuditContext(input);
  await requireInvoiceCustomer(trx, scope, customerId);
  const items = await prepareInvoiceItems(trx, { ...scope, currency }, input.items ?? []);
  const subtotal = invoiceSubtotal(items, input.discount_minor ?? 0n, input.tax_minor ?? 0n);
  const invoice = await trx
    .insertInto("invoices")
    .values({
      ...fields,
      ...scope,
      id,
      customer_id: customerId,
      currency,
      subscription_id: subscriptionId ?? null,
      subtotal_minor: subtotal,
      status: "draft",
    })
    .onConflict((conflict) => conflict.doNothing())
    .returning(invoicePrivateColumns)
    .executeTakeFirst();
  if (!invoice) throw new InvoiceError("invoice_conflict");
  assertSubscriptionInvoiceItems(invoice, items);
  await insertInvoiceItems(trx, invoice, items);
  await auditInvoice(trx, invoice, "invoice.created", input);
  return publicInvoice(invoice);
}

export async function createInvoice(
  trx: Transaction<Database>,
  input: CreateInvoiceInput,
): Promise<Invoice> {
  billingAuditContext(input);
  const scope = billingScope(input);
  billingUuid(input.id);
  normalizeInvoiceDraftFields(input);
  await lockInvoiceMerchant(trx, scope, true);
  return insertInvoiceDraft(trx, input);
}

export async function updateInvoiceDraft(
  trx: Transaction<Database>,
  input: UpdateInvoiceDraftInput,
): Promise<Invoice> {
  billingAuditContext(input);
  const fields = normalizeInvoiceDraftFields(input);
  if (Object.keys(fields).length === 0)
    throw new RangeError("Invoice update requires at least one field");
  const current = await lockInvoiceContext(trx, input);
  requireDraft(current);
  if (
    input.period !== undefined &&
    current.subscription_id !== null &&
    (input.period === null ||
      input.period.start.getTime() !== current.period_start?.getTime() ||
      input.period.end.getTime() !== current.period_end?.getTime())
  )
    throw new InvoiceError("subscription_terms_mismatch");
  const discount = input.discount_minor ?? current.discount_minor;
  const tax = input.tax_minor ?? current.tax_minor;
  if (
    discount > current.subtotal_minor ||
    current.subtotal_minor - discount + tax > MAX_BILLING_AMOUNT
  )
    throw new InvoiceError("invalid_totals");
  let invoice: Invoice;
  try {
    invoice = await trx
      .updateTable("invoices")
      .set(fields)
      .where("id", "=", current.id)
      .where("merchant_id", "=", current.merchant_id)
      .where("mode", "=", current.mode)
      .returning(invoiceColumns)
      .executeTakeFirstOrThrow();
  } catch (error) {
    if (
      error !== null &&
      typeof error === "object" &&
      "constraint" in error &&
      error.constraint === "invoices_number_key"
    )
      throw new InvoiceError("invoice_conflict");
    throw error;
  }
  await auditInvoice(trx, invoice, "invoice.updated", input);
  return invoice;
}

export async function updateInvoiceMetadata(
  trx: Transaction<Database>,
  input: UpdateInvoiceMetadataInput,
): Promise<Invoice> {
  billingAuditContext(input);
  assertBillingMetadata(input.metadata);
  const current = await lockInvoiceContext(trx, input);
  const invoice = await trx
    .updateTable("invoices")
    .set({ metadata: input.metadata })
    .where("id", "=", current.id)
    .where("merchant_id", "=", current.merchant_id)
    .where("mode", "=", current.mode)
    .returning(invoiceColumns)
    .executeTakeFirstOrThrow();
  await auditInvoice(trx, invoice, "invoice.metadata_updated", input);
  return invoice;
}
