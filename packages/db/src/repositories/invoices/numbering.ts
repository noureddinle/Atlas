import { MAX_INT64 } from "@atlas/shared";
import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { billingScope } from "../shared/billing.js";
import { lockInvoiceMerchant } from "./context.js";
import type { InvoiceScope } from "./types.js";

const MAX_INVOICE_NUMBER = MAX_INT64;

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
    .executeTakeFirstOrThrow();

  const highestExisting = BigInt(existing.last_value);
  const lastValue =
    counter && counter.last_value > highestExisting ? counter.last_value : highestExisting;

  if (lastValue >= MAX_INVOICE_NUMBER) {
    throw new RangeError("Invoice numbering is exhausted for this merchant");
  }

  const nextValue = lastValue + 1n;

  await trx
    .insertInto("invoice_number_counters")
    .values({ ...scope, last_value: nextValue })
    .onConflict((conflict) =>
      conflict.columns(["merchant_id"]).doUpdateSet({ last_value: nextValue }),
    )
    .execute();

  return `INV-${nextValue.toString().padStart(6, "0")}`;
}
