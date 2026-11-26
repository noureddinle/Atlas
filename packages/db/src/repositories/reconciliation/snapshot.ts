import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import type { LedgerReconciliationSnapshot, ReconciliationScope } from "./types.js";

export async function readReconciliationSnapshot(
  trx: Transaction<Database>,
  scope: ReconciliationScope,
  cutoff: Date,
): Promise<LedgerReconciliationSnapshot> {
  await sql`LOCK TABLE public.ledger_transactions, public.ledger_entries IN SHARE MODE`.execute(
    trx,
  );
  const result = await sql<LedgerReconciliationSnapshot>`
    WITH accounts AS (
      SELECT a.id, a.type, a.wallet_id, a.currency,
        a.normal_balance, a.allow_negative,
        CASE WHEN a.wallet_id IS NULL
          THEN a.payment_provider_id
          ELSE w.payment_provider_id
        END AS payment_provider_id,
        b.balance_minor AS cached_minor
      FROM public.ledger_accounts a
      LEFT JOIN public.wallets w ON w.id = a.wallet_id
      LEFT JOIN public.account_balances b ON b.account_id = a.id
      WHERE a.currency = ${scope.currency}
    ), history AS (
      SELECT e.account_id,
        SUM(CASE WHEN e.direction::text = a.normal_balance::text THEN e.amount_minor ELSE -e.amount_minor END) AS current_minor,
        COALESCE(SUM(CASE WHEN e.direction::text = a.normal_balance::text THEN e.amount_minor ELSE -e.amount_minor END)
          FILTER(WHERE t.posted_at <= ${cutoff}), 0) AS cutoff_minor,
        COUNT(*) FILTER(WHERE t.posted_at <= ${cutoff}) AS entry_count,
        COALESCE(MAX(e.id) FILTER(WHERE t.posted_at <= ${cutoff}), 0) AS high_water
      FROM public.ledger_entries e JOIN public.ledger_transactions t ON t.id = e.transaction_id
      JOIN accounts a ON a.id = e.account_id GROUP BY e.account_id
    ), facts AS (
      SELECT a.*, COALESCE(h.current_minor, 0) AS current_minor, COALESCE(h.cutoff_minor, 0) AS cutoff_minor,
        COALESCE(h.entry_count, 0) AS entry_count, COALESCE(h.high_water, 0) AS high_water
      FROM accounts a LEFT JOIN history h ON h.account_id = a.id
    ), scoped AS (
      SELECT * FROM facts WHERE
        (
          type IN (
            'merchant_pending',
            'merchant_available',
            'merchant_reserved',
            'merchant_pot'
          )
          AND payment_provider_id = ${scope.payment_provider_id}
        )
        OR (
          type IN ('safeguarding_asset', 'payment_provider_receivable')
          AND payment_provider_id = ${scope.payment_provider_id}
        )
    ), wallet_configuration AS (
      SELECT w.id FROM public.wallets w
      LEFT JOIN public.ledger_accounts a ON a.wallet_id = w.id
        AND a.type IN (
          'merchant_pending',
          'merchant_available',
          'merchant_reserved'
        )
      WHERE w.payment_provider_id = ${scope.payment_provider_id} AND w.currency = ${scope.currency}
      GROUP BY w.id HAVING COUNT(a.id) <> 3 OR COUNT(a.id) FILTER(
        WHERE a.type IN ('merchant_pending', 'merchant_available', 'merchant_reserved')
          AND a.normal_balance = 'credit' AND NOT a.allow_negative AND a.payment_provider_id IS NULL AND a.currency = ${scope.currency}) <> 3
    )
    SELECT clock_timestamp() AS snapshot_at,
      COALESCE(SUM(cutoff_minor) FILTER(WHERE wallet_id IS NOT NULL), 0)::text AS liabilities_minor,
      COALESCE(SUM(cutoff_minor) FILTER(WHERE type = 'safeguarding_asset'), 0)::text AS safeguard_minor,
      COALESCE(SUM(cutoff_minor) FILTER(WHERE type = 'payment_provider_receivable'), 0)::text AS receivable_minor,
      COUNT(*) FILTER(WHERE cached_minor IS NULL OR cached_minor::numeric <> current_minor OR current_minor < 0 OR cutoff_minor < 0)::text AS cache_issue_count,
      ((SELECT COUNT(*) FROM wallet_configuration)
        + ABS(COUNT(*) FILTER(WHERE type = 'safeguarding_asset' AND wallet_id IS NULL AND normal_balance = 'debit' AND NOT allow_negative) - 1)
        + ABS(COUNT(*) FILTER(WHERE type = 'payment_provider_receivable' AND wallet_id IS NULL AND normal_balance = 'debit' AND NOT allow_negative) - 1))::text AS configuration_issue_count,
      (SELECT COALESCE(SUM(ABS(cutoff_minor)), 0)::text FROM facts
        WHERE type IN ('safeguarding_asset', 'payment_provider_receivable') AND payment_provider_id IS NULL) AS unallocated_asset_minor,
      (SELECT COALESCE(SUM(ABS(cutoff_minor)), 0)::text FROM facts
        WHERE type IN (
          'merchant_pending',
          'merchant_available',
          'merchant_reserved',
          'merchant_pot'
        )
        AND payment_provider_id IS NULL) AS unallocated_liabilities_minor,
      COALESCE(SUM(entry_count), 0)::text AS journal_entry_count,
      COALESCE(MAX(high_water), 0)::text AS high_water_entry_id
    FROM scoped
  `.execute(trx);
  const snapshot = result.rows[0];
  if (!snapshot) throw new Error("Reconciliation snapshot did not return a result");
  return snapshot;
}
