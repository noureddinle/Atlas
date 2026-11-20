import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0036_tax_rates/01_tax_rates.sql",
    "0036_tax_rates/02_merchant_tax_settings.sql",
    "0036_tax_rates/03_invoice_tax_schema.sql",
    "0036_tax_rates/04_invoice_tax_guards.sql",
    "0036_tax_rates/05_invoice_finalization.sql",
    "0036_tax_rates/06_invoice_tax_reconciliation.sql",
  ]);
}
