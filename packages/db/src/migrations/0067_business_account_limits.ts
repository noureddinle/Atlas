import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0067_business_account_limits/01_profiles.sql",
    "0067_business_account_limits/02_binding.sql",
    "0067_business_account_limits/03_lifecycle.sql",
    "0067_business_account_limits/04_effective_limits.sql",
    "0067_business_account_limits/05_payment_limits.sql",
    "0067_business_account_limits/06_outgoing_limits.sql",
    "0067_business_account_limits/07_seed_backfill.sql",
  ]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error("Business account limits are forward-only. Use a new migration for changes.");
}
