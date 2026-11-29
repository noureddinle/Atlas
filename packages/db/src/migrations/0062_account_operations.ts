import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0062_account_operations/01_pot_accounts.sql",
    "0062_account_operations/02_transfer_routes.sql",
    "0062_account_operations/03_account_ledger_guards.sql",
    "0062_account_operations/04_payout_sources.sql",
    "0062_account_operations/05_session_only_accounts.sql",
  ]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error(
    "Account operations migration is forward-only. Use a new migration to change it.",
  );
}
