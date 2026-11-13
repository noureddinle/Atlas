import { sql, type Transaction, type Updateable } from "kysely";
import type { Database } from "../../client/types.js";
import { invoiceItemColumns, invoicePrivateColumns } from "./columns.js";
import type { CalculatedInvoiceItem, InvoiceTaxPlan } from "./taxes.js";
import type { InvoiceItem, InvoicePrivate } from "./types.js";

export async function deleteInvoiceTaxSnapshots(
  trx: Transaction<Database>,
  invoice: InvoicePrivate,
): Promise<void> {
  await trx
    .deleteFrom("invoice_item_taxes")
    .where("invoice_id", "=", invoice.id)
    .where("merchant_id", "=", invoice.merchant_id)
    .where("mode", "=", invoice.mode)
    .execute();
}

export async function insertInvoiceTaxSnapshots(
  trx: Transaction<Database>,
  invoice: InvoicePrivate,
  items: readonly InvoiceItem[],
  calculated: readonly CalculatedInvoiceItem[],
): Promise<void> {
  const taxes = new Map(calculated.map((item) => [item.position, item.tax]));
  const rows = items.flatMap((item) => {
    const tax = taxes.get(item.position);
    return tax == null
      ? []
      : [
          {
            ...tax,
            invoice_item_id: item.id,
            invoice_id: invoice.id,
            merchant_id: invoice.merchant_id,
            mode: invoice.mode,
            currency: invoice.currency,
          },
        ];
  });
  if (rows.length !== 0) await trx.insertInto("invoice_item_taxes").values(rows).execute();
}

/** Recalculate a locked draft while retaining its line IDs and creation times. */
export async function applyInvoiceTaxPlan(
  trx: Transaction<Database>,
  current: InvoicePrivate,
  plan: InvoiceTaxPlan,
  fields: Updateable<Database["invoices"]> = {},
): Promise<InvoicePrivate> {
  await deleteInvoiceTaxSnapshots(trx, current);
  const invoice = await trx
    .updateTable("invoices")
    .set({ ...fields, ...plan.fields })
    .where("id", "=", current.id)
    .where("merchant_id", "=", current.merchant_id)
    .where("mode", "=", current.mode)
    .returning(invoicePrivateColumns)
    .executeTakeFirstOrThrow();
  if (plan.items.length !== 0) {
    const allocations = plan.items.map(
      (item) => sql`WHEN ${item.position} THEN ${item.discount_minor.toString()}::bigint`,
    );
    const items = await trx
      .updateTable("invoice_items")
      .set({
        discount_minor: sql<bigint>`CASE position ${sql.join(allocations, sql` `)} ELSE discount_minor END`,
      })
      .where("invoice_id", "=", current.id)
      .where("merchant_id", "=", current.merchant_id)
      .where("mode", "=", current.mode)
      .returning(invoiceItemColumns)
      .execute();
    await insertInvoiceTaxSnapshots(trx, invoice, items, plan.items);
  }
  return invoice;
}
