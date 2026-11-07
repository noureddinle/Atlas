import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0002_wallets_and_ledger.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    DROP VIEW wallet_balances RESTRICT;
    DROP TABLE monitoring_alerts, reconciliation_runs, account_balances,
      ledger_entries, ledger_transactions, payouts, ledger_accounts,
      wallets, wallet_tier_limits RESTRICT;
    DROP FUNCTION ledger_entries_immutable(), ledger_apply_entry(),
      ledger_check_balanced() RESTRICT;
    DROP TYPE alert_status, payout_status, ledger_txn_type, ledger_account_type,
      entry_direction, normal_side, wallet_status, wallet_tier RESTRICT;
  `)
    .execute(db);
}
