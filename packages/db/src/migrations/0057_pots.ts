import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0057_pots/01_types.sql",
    "0057_pots/02_pots.sql",
    "0057_pots/03_transfers.sql",
    "0057_pots/04_ledger_accounts.sql",
    "0057_pots/05_pot_lifecycle.sql",
    "0057_pots/06_pot_ledger_guards.sql",
    "0057_pots/07_transfer_lifecycle.sql",
    "0057_pots/08_transfer_reservations.sql",
    "0057_pots/09_transfer_completions.sql",
    "0057_pots/10_payment_capacity.sql",
  ]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error(
    "Pots migration is forward-only. Use a new migration to change it.",
  );
}