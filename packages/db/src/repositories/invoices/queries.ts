import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { billingScope, billingUuid } from "../shared/billing.js";
import { assertValidDate, pageLimit } from "../shared/validation.js";
import {
  invoiceColumns,
  invoiceItemColumns,
  invoicePaymentColumns,
  invoicePrivateColumns,
} from "./columns.js";
import { InvoiceError } from "./errors.js";
import type {
  FindSubscriptionInvoiceInput,
  Invoice,
  InvoiceBalance,
  InvoiceItem,
  InvoicePage,
  InvoicePaymentPage,
  InvoicePrivate,
  InvoiceScope,
  InvoiceTarget,
  ListInvoicePaymentsInput,
  ListInvoicesInput,
} from "./types.js";
import { assertInvoiceStatus } from "./validation.js";

function scopedInvoices(db: Kysely<Database>, scope: InvoiceScope) {
  return db
    .selectFrom("invoices")
    .where("invoices.merchant_id", "=", scope.merchant_id)
    .where("invoices.mode", "=", scope.mode);
}

export async function findInvoiceById(
  db: Kysely<Database>,
  input: InvoiceTarget,
): Promise<Invoice | undefined> {
  return scopedInvoices(db, billingScope(input))
    .select(invoiceColumns)
    .where("id", "=", billingUuid(input.invoice_id))
    .executeTakeFirst();
}

export async function findInvoicePrivateById(
  db: Kysely<Database>,
  input: InvoiceTarget,
): Promise<InvoicePrivate | undefined> {
  return scopedInvoices(db, billingScope(input))
    .select(invoicePrivateColumns)
    .where("id", "=", billingUuid(input.invoice_id))
    .executeTakeFirst();
}

export async function lockInvoiceById(
  trx: Transaction<Database>,
  input: InvoiceTarget,
): Promise<InvoicePrivate | undefined> {
  return scopedInvoices(trx, billingScope(input))
    .select(invoicePrivateColumns)
    .where("id", "=", billingUuid(input.invoice_id))
    .forUpdate()
    .executeTakeFirst();
}

export async function listInvoices(
  db: Kysely<Database>,
  input: ListInvoicesInput,
): Promise<InvoicePage> {
  const scope = billingScope(input);
  const limit = pageLimit(input.limit, "Invoices");
  let query = scopedInvoices(db, scope)
    .select(invoiceColumns)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.customer_id !== undefined)
    query = query.where("customer_id", "=", billingUuid(input.customer_id));
  if (input.subscription_id !== undefined)
    query = query.where("subscription_id", "=", billingUuid(input.subscription_id));
  if (input.status !== undefined) {
    assertInvoiceStatus(input.status);
    query = query.where("status", "=", input.status);
  }
  if (input.after_invoice_id !== undefined) {
    const cursor = scopedInvoices(db, scope)
      .select(["created_at", "id"])
      .where("id", "=", billingUuid(input.after_invoice_id));
    query = query.where(sql<boolean>`(invoices.created_at, invoices.id) < (${cursor})`);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
}

export async function findSubscriptionInvoice(
  db: Kysely<Database>,
  input: FindSubscriptionInvoiceInput,
  options: { include_void?: boolean } = {},
): Promise<Invoice | undefined> {
  assertValidDate(input.period_start, "Invoice period start");

  let query = scopedInvoices(db, billingScope(input))
    .select(invoiceColumns)
    .where("subscription_id", "=", billingUuid(input.subscription_id))
    .where("period_start", "=", input.period_start);

  if (!options.include_void) {
    query = query.where("status", "!=", "void");
  }

  return query
    .orderBy(sql<boolean>`status = 'void'`, "asc")
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(1)
    .executeTakeFirst();
}

export async function listInvoiceItems(
  db: Kysely<Database>,
  input: InvoiceTarget,
): Promise<InvoiceItem[]> {
  const scope = billingScope(input);
  return db
    .selectFrom("invoice_items")
    .select(invoiceItemColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("invoice_id", "=", billingUuid(input.invoice_id))
    .orderBy("position", "asc")
    .execute();
}

export async function listInvoicePayments(
  db: Kysely<Database>,
  input: ListInvoicePaymentsInput,
): Promise<InvoicePaymentPage> {
  const scope = billingScope(input);
  const limit = pageLimit(input.limit, "Invoice payments");
  const base = db
    .selectFrom("invoice_payments")
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("invoice_id", "=", billingUuid(input.invoice_id));
  let query = base
    .select(invoicePaymentColumns)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_invoice_payment_id !== undefined) {
    const cursor = base
      .select(["created_at", "id"])
      .where("id", "=", billingUuid(input.after_invoice_payment_id));
    query = query.where(
      sql<boolean>`(invoice_payments.created_at, invoice_payments.id) < (${cursor})`,
    );
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
}

export async function getInvoiceBalance(
  db: Kysely<Database>,
  input: InvoiceTarget,
): Promise<InvoiceBalance | undefined> {
  // Read totals and receipts from one PostgreSQL statement snapshot.
  const row = await scopedInvoices(db, billingScope(input))
    .select("total_minor")
    .select(
      sql<string>`(
      SELECT COALESCE(SUM(receipt.amount_minor), 0)::text
      FROM public.invoice_payments AS receipt
      WHERE receipt.invoice_id = invoices.id
        AND receipt.merchant_id = invoices.merchant_id
        AND receipt.mode = invoices.mode
    )`.as("captured"),
    )
    .where("invoices.id", "=", billingUuid(input.invoice_id))
    .executeTakeFirst();
  if (!row) return undefined;
  if (row.total_minor === null) throw new InvoiceError("invalid_totals");
  const captured = BigInt(row.captured);
  return {
    total_minor: row.total_minor,
    captured_minor: captured,
    remaining_minor: row.total_minor > captured ? row.total_minor - captured : 0n,
    overpaid_minor: captured > row.total_minor ? captured - row.total_minor : 0n,
  };
}
