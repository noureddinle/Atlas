import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0054_remove_env_mode.sql"]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error("Rebuild the development database to restore the previous schema.");
}
