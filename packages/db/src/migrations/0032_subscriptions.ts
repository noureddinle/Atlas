import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0032_subscriptions/01_schema.sql",
    "0032_subscriptions/02_guards.sql",
    "0032_subscriptions/03_invoice_links.sql",
  ]);
}
