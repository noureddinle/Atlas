import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0035_assistant_jobs.sql"]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable("assistant_jobs").execute();
}
