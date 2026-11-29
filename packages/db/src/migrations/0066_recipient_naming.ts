import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0066_recipient_naming.sql"]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error("Recipient naming is forward-only. Use a new migration to change it.");
}
