import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0033_naming_cleanup/01_plans.sql",
    "0033_naming_cleanup/02_checkout_origins.sql",
    "0033_naming_cleanup/03_subscription_guard.sql",
  ]);
}
