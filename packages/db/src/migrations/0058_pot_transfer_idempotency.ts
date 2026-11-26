import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0058_pot_transfer_idempotency.sql"]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error(
    "Pot transfer idempotency migration is forward-only. Use a new migration to change it.",
  );
}
