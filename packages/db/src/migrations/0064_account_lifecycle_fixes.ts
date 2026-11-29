import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0064_account_lifecycle_fixes/01_closure_attempts.sql",
    "0064_account_lifecycle_fixes/02_payout_failure_codes.sql",
  ]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error("Account lifecycle fixes are forward-only. Use a new migration to change them.");
}
