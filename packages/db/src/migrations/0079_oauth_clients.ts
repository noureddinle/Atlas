import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0079_oauth_clients.sql"]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0079_oauth_clients.down.sql"]);
}
