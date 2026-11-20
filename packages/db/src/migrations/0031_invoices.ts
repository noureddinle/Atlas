import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0031_invoices/01_schema.sql",
    "0031_invoices/02_document_guards.sql",
    "0031_invoices/03_payment_receipts.sql",
  ]);
}
