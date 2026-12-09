import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0076_event_source_time.sql"]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0076_event_source_time.down.sql"]);
}
