import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0061_business_accounts/01_types.sql",
    "0061_business_accounts/02_applications.sql",
    "0061_business_accounts/03_business_accounts.sql",
    "0061_business_accounts/04_application_lifecycle.sql",
    "0061_business_accounts/05_business_account_lifecycle.sql",
  ]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error("Business accounts migration is forward-only. Use a new migration to change it.");
}
