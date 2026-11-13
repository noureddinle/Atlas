import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { billingAuditContext, MAX_BILLING_AMOUNT } from "../shared/billing.js";
import { invoiceItemColumns, invoicePrivateColumns } from "./columns.js";
import { auditInvoice, lockInvoiceContext, publicInvoice, requireDraft } from "./context.js";
import { InvoiceError } from "./errors.js";
import { deleteInvoiceTaxSnapshots, insertInvoiceTaxSnapshots } from "./tax-snapshots.js";
import { buildInvoiceTaxPlan, type CalculatedInvoiceItem } from "./taxes.js";
import type {
  Invoice,
  InvoiceItemInput,
  InvoicePrivate,
  InvoiceScope,
  ReplaceInvoiceItemsInput,
} from "./types.js";
import { normalizeInvoiceItems } from "./validation.js";

export interface PreparedInvoiceItem {
  price_id: string | null;
  description: string;
  quantity: number;
  unit_amount_minor: bigint;
  position: number;
  tax_rate_override: boolean;
  tax_rate_id: string | null;
}

export async function prepareInvoiceItems(
  trx: Transaction<Database>,
  scope: InvoiceScope & { currency: string },
  input: readonly InvoiceItemInput[],
): Promise<PreparedInvoiceItem[]> {
  const items = normalizeInvoiceItems(input);
  const ids = [...new Set(items.flatMap((item) => (item.price_id == null ? [] : [item.price_id])))];
  const prices =
    ids.length === 0
      ? []
      : await trx
          .selectFrom("product_prices")
          .select(["id", "unit_amount_minor"])
          .where("merchant_id", "=", scope.merchant_id)
          .where("mode", "=", scope.mode)
          .where("currency", "=", scope.currency)
          .where("id", "in", ids)
          .execute();
  const amounts = new Map(prices.map((price) => [price.id, price.unit_amount_minor]));
  return items.map((item, index) => {
    const amount = item.price_id == null ? item.unit_amount_minor : amounts.get(item.price_id);
    if (amount === undefined) throw new InvoiceError("price_not_eligible");
    if (amount * BigInt(item.quantity) > MAX_BILLING_AMOUNT)
      throw new InvoiceError("invalid_totals");
    return {
      price_id: item.price_id ?? null,
      description: item.description,
      quantity: item.quantity,
      unit_amount_minor: amount,
      position: index + 1,
      tax_rate_override: item.tax_rate_id !== undefined,
      tax_rate_id: item.tax_rate_id ?? null,
    };
  });
}

export function assertSubscriptionInvoiceItems(
  invoice: Invoice,
  items: readonly Pick<PreparedInvoiceItem, "price_id" | "quantity">[],
): void {
  if (invoice.subscription_id === null) return;
  const quantity = items
    .filter((item) => item.price_id === invoice.subscription_price_id)
    .reduce((sum, item) => sum + BigInt(item.quantity), 0n);
  if (quantity !== BigInt(invoice.subscription_quantity ?? 0))
    throw new InvoiceError("subscription_terms_mismatch");
}

export async function insertInvoiceItems(
  trx: Transaction<Database>,
  invoice: InvoicePrivate,
  items: readonly CalculatedInvoiceItem[],
): Promise<void> {
  if (items.length === 0) return;
  const inserted = await trx
    .insertInto("invoice_items")
    .values(
      items.map(({ tax: _tax, ...item }) => ({
        ...item,
        invoice_id: invoice.id,
        merchant_id: invoice.merchant_id,
        mode: invoice.mode,
        currency: invoice.currency,
      })),
    )
    .returning(invoiceItemColumns)
    .execute();
  await insertInvoiceTaxSnapshots(trx, invoice, inserted, items);
}

export async function replaceInvoiceItems(
  trx: Transaction<Database>,
  input: ReplaceInvoiceItemsInput,
): Promise<Invoice> {
  billingAuditContext(input);
  normalizeInvoiceItems(input.items);
  const current = await lockInvoiceContext(trx, input);
  requireDraft(current);
  const items = await prepareInvoiceItems(trx, current, input.items);
  assertSubscriptionInvoiceItems(current, items);
  const plan = await buildInvoiceTaxPlan(trx, current, items, {}, current);
  await deleteInvoiceTaxSnapshots(trx, current);
  await trx
    .deleteFrom("invoice_items")
    .where("invoice_id", "=", current.id)
    .where("merchant_id", "=", current.merchant_id)
    .where("mode", "=", current.mode)
    .execute();
  const invoice = await trx
    .updateTable("invoices")
    .set(plan.fields)
    .where("id", "=", current.id)
    .where("merchant_id", "=", current.merchant_id)
    .where("mode", "=", current.mode)
    .returning(invoicePrivateColumns)
    .executeTakeFirstOrThrow();
  await insertInvoiceItems(trx, invoice, plan.items);
  await auditInvoice(trx, invoice, "invoice.items_replaced", input);
  return publicInvoice(invoice);
}
