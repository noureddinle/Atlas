import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0011_payout_completion.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.payouts, public.ledger_transactions, public.ledger_entries IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM public.payouts WHERE processing_started_at IS NOT NULL) THEN
        RAISE EXCEPTION 'Payout processing history exists; rollback refuses to discard it' USING ERRCODE = '23514';
      END IF;
    END $$;
    DROP TRIGGER payouts_completion_consistent ON public.payouts;
    DROP TRIGGER ledger_payout_completion_consistent ON public.ledger_transactions;
    DROP TRIGGER ledger_entries_payout_completion_consistent ON public.ledger_entries;
    DROP TRIGGER payouts_guard_processing ON public.payouts;
    DROP FUNCTION public.payouts_check_completion(), public.payouts_guard_processing() RESTRICT;
    DROP INDEX public.payouts_partner_transfer_ref_key;
    ALTER TABLE public.payouts DROP COLUMN processing_started_at;
  `)
    .execute(db);
}
