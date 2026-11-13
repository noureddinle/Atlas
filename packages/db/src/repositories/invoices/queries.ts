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
  InvoiceItemWithTax,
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
): Promise<InvoiceItemWithTax[]> {
  const scope = billingScope(input);
  const rows = await db
    .selectFrom("invoice_items")
    .leftJoin("invoice_item_taxes as tax", (join) =>
      join
        .onRef("tax.invoice_item_id", "=", "invoice_items.id")
        .onRef("tax.merchant_id", "=", "invoice_items.merchant_id")
        .onRef("tax.mode", "=", "invoice_items.mode"),
    )
    .select(invoiceItemColumns.map((column) => `invoice_items.${column}` as const))
    .select([
      "tax.tax_rate_id as snapshot_rate_id",
      "tax.display_name as snapshot_name",
      "tax.country as snapshot_country",
      "tax.percentage as snapshot_percentage",
      "tax.inclusive as snapshot_inclusive",
      "tax.taxable_amount_minor as snapshot_base",
      "tax.amount_minor as snapshot_amount",
      "tax.created_at as snapshot_created_at",
    ])
    .where("invoice_items.merchant_id", "=", scope.merchant_id)
    .where("invoice_items.mode", "=", scope.mode)
    .where("invoice_items.invoice_id", "=", billingUuid(input.invoice_id))
    .orderBy("invoice_items.position", "asc")
    .execute();
  return rows.map(
    ({
      snapshot_rate_id,
      snapshot_name,
      snapshot_country,
      snapshot_percentage,
      snapshot_inclusive,
      snapshot_base,
      snapshot_amount,
      snapshot_created_at,
      ...item
    }) => {
      if (snapshot_rate_id === null) return { ...item, tax: null };
      if (
        snapshot_name === null ||
        snapshot_country === null ||
        snapshot_percentage === null ||
        snapshot_inclusive === null ||
        snapshot_base === null ||
        snapshot_amount === null ||
        snapshot_created_at === null
      )
        throw new Error("Incomplete invoice tax snapshot");
      return {
        ...item,
        tax: {
          invoice_item_id: item.id,
          invoice_id: item.invoice_id,
          merchant_id: item.merchant_id,
          mode: item.mode,
          currency: item.currency,
          tax_rate_id: snapshot_rate_id,
          display_name: snapshot_name,
          country: snapshot_country,
          percentage: snapshot_percentage,
          inclusive: snapshot_inclusive,
          taxable_amount_minor: snapshot_base,
          amount_minor: snapshot_amount,
          created_at: snapshot_created_at,
        },
      };
    },
  );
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
