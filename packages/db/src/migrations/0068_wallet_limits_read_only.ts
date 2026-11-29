import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0068_wallet_limits_read_only.sql"]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error(
    "Read-only wallet limits are forward-only. Use a new migration for changes.",
  );
}