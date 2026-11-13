import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0038_billing_taxes/01_configuration.sql",
    "0038_billing_taxes/02_checkout_quotes.sql",
    "0038_billing_taxes/03_checkout_line_taxes.sql",
    "0038_billing_taxes/04_checkout_quote_guards.sql",
    "0038_billing_taxes/05_checkout_line_guards.sql",
    "0038_billing_taxes/06_checkout_tax_guards.sql",
    "0038_billing_taxes/07_checkout_reconciliation.sql",
    "0038_billing_taxes/08_configuration_guards.sql",
  ]);
}
