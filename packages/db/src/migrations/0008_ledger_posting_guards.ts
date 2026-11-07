import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0008_ledger_posting_guards.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.ledger_transactions, public.ledger_entries IN ACCESS EXCLUSIVE MODE;
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM public.ledger_transactions
        WHERE merchant_id IS NOT NULL OR request_hash IS NOT NULL
          OR reversal_of IS NOT NULL OR posting_xid IS NOT NULL) THEN
        RAISE EXCEPTION 'Ledger posting metadata exists; rollback refuses to discard it'
          USING ERRCODE = '23514';
      END IF;
    END $$;

    DROP TRIGGER ledger_transactions_no_truncate ON public.ledger_transactions;
    DROP TRIGGER ledger_entries_no_truncate ON public.ledger_entries;
    DROP TRIGGER ledger_transactions_reversal_exact ON public.ledger_transactions;
    DROP TRIGGER ledger_entries_reversal_exact ON public.ledger_entries;
    DROP TRIGGER ledger_entries_guard_posting ON public.ledger_entries;
    DROP TRIGGER ledger_transactions_prepare_posting ON public.ledger_transactions;
    DROP FUNCTION public.ledger_check_reversal(), public.ledger_guard_entry_posting(),
      public.ledger_prepare_posting() RESTRICT;
    DROP INDEX public.ledger_transactions_merchant_mode_posted_idx;
    ALTER TABLE public.ledger_transactions
      DROP CONSTRAINT ledger_transactions_reversal_once,
      DROP CONSTRAINT ledger_transactions_reversal_not_self,
      DROP CONSTRAINT ledger_transactions_reversal_type,
      DROP CONSTRAINT ledger_transactions_request_hash_format,
      DROP COLUMN reversal_of,
      DROP COLUMN request_hash,
      DROP COLUMN posting_xid,
      DROP COLUMN merchant_id;
  `)
    .execute(db);
}
