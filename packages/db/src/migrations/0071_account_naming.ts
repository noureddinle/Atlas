import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0071_account_naming.sql"]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error("Account naming is forward-only. Use a new migration to change it.");
}
