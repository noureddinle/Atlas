import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0065_ledger_reference_indexes.sql"]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error("Ledger reference indexes are forward-only. Use a new migration to change them.");
}
