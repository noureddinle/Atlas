import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { billingScope } from "../shared/billing.js";
import { lockInvoiceMerchant } from "./context.js";
import type { InvoiceScope } from "./types.js";

const MAX_INVOICE_NUMBER = 9_223_372_036_854_775_807n;

export async function allocateInvoiceNumber(
  trx: Transaction<Database>,
  input: InvoiceScope,
): Promise<string> {
  const scope = billingScope(input);
  await lockInvoiceMerchant(trx, scope, true);

  const counter = await trx
    .selectFrom("invoice_number_counters")
    .select("last_value")
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .forUpdate()
    .executeTakeFirst();

  const existing = await trx
    .selectFrom("invoices")
    .select(
      sql<string>`coalesce(max(
        case when number ~ '^INV-[0-9]+$'
          then substring(number from 5)::numeric
        end
      ), 0)::text`.as("last_value"),
    )
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirstOrThrow();

  const highestExisting = BigInt(existing.last_value);
  const lastValue =
    counter && counter.last_value > highestExisting
      ? counter.last_value
      : highestExisting;

  if (lastValue >= MAX_INVOICE_NUMBER) {
    throw new RangeError(
      "Invoice numbering is exhausted for this merchant and mode",
    );
  }

  const nextValue = lastValue + 1n;

  await trx
    .insertInto("invoice_number_counters")
    .values({ ...scope, last_value: nextValue })
    .onConflict((conflict) =>
      conflict
        .columns(["merchant_id", "mode"])
        .doUpdateSet({ last_value: nextValue }),
    )
    .execute();

  return `INV-${nextValue.toString().padStart(6, "0")}`;
}