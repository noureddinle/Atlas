import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(
      await readFile(new URL("../../sql/0015_partner_reconciliation.sql", import.meta.url), "utf8"),
    )
    .execute(db);
}
export async function down(db: Kysely<unknown>): Promise<void> {
  const original = await readFile(
    new URL("../../sql/0008_ledger_posting_guards.sql", import.meta.url),
    "utf8",
  );
  const start = original.indexOf("CREATE FUNCTION public.ledger_prepare_posting(");
  const end = original.indexOf("END $$;", start);
  if (start < 0 || end < 0) throw new Error("Original ledger posting function is missing");
  const restore = original
    .slice(start, end + "END $$;".length)
    .replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION");
  await sql
    .raw(`
    LOCK TABLE public.ledger_transactions, public.ledger_entries, public.reconciliation_runs IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM public.reconciliation_runs WHERE request_hash IS NOT NULL OR currency IS NOT NULL
        OR run_key IS NOT NULL OR statement_reference IS NOT NULL OR statement_as_of IS NOT NULL OR snapshot_at IS NOT NULL
        OR ledger_receivable_minor IS NOT NULL OR cache_issue_count IS NOT NULL OR configuration_issue_count IS NOT NULL
        OR unallocated_asset_minor IS NOT NULL OR unallocated_liabilities_minor IS NOT NULL
        OR journal_entry_count IS NOT NULL OR high_water_entry_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Reconciliation snapshots exist; rollback refuses to discard them' USING ERRCODE = '23514';
      END IF;
    END $$;
    DROP TRIGGER reconciliation_runs_preserve_snapshot ON public.reconciliation_runs;
    DROP TRIGGER reconciliation_runs_no_truncate ON public.reconciliation_runs;
    DROP FUNCTION public.reconciliation_preserve_snapshot() RESTRICT;
    DROP INDEX public.reconciliation_runs_legacy_day_key;
    DROP INDEX public.reconciliation_runs_request_key;
    DROP INDEX public.reconciliation_runs_partner_scope_idx;
    ALTER TABLE public.reconciliation_runs DROP CONSTRAINT reconciliation_runs_fingerprint,
      DROP COLUMN overall_status, DROP COLUMN currency, DROP COLUMN run_key, DROP COLUMN request_hash,
      DROP COLUMN statement_reference, DROP COLUMN statement_as_of, DROP COLUMN snapshot_at,
      DROP COLUMN ledger_receivable_minor, DROP COLUMN cache_issue_count, DROP COLUMN configuration_issue_count,
      DROP COLUMN unallocated_asset_minor, DROP COLUMN unallocated_liabilities_minor,
      DROP COLUMN journal_entry_count, DROP COLUMN high_water_entry_id,
      ADD CONSTRAINT reconciliation_runs_run_date_mode_partner_id_key UNIQUE(run_date, mode, partner_id);
    ${restore}
  `)
    .execute(db);
}
