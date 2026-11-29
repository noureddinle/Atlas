import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0069_payout_returns/01_types.sql",
    "0069_payout_returns/02_returns.sql",
    "0069_payout_returns/03_lifecycle.sql",
    "0069_payout_returns/04_journal_guards.sql",
    "0069_payout_returns/05_notifications.sql",
  ]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error(
    "Payout returns are forward-only. Use a new migration for changes.",
  );
}