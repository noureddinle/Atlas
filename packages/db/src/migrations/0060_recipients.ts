import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0060_recipients/01_accounts.sql",
    "0060_recipients/02_challenges.sql",
    "0060_recipients/03_confirmation_link.sql",
    "0060_recipients/04_recipient_hash.sql",
    "0060_recipients/05_challenge_guards.sql",
    "0060_recipients/06_account_guards.sql",
    "0060_recipients/07_completion_guard.sql",
  ]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error("Recipients migration is forward-only. Use a new migration to change it.");
}
