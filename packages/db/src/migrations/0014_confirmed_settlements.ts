import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(
      await readFile(new URL("../../sql/0014_confirmed_settlements.sql", import.meta.url), "utf8"),
    )
    .execute(db);
}
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.settlements, public.settlement_lines, public.payments,
      public.ledger_transactions, public.ledger_entries IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM public.settlements WHERE request_hash IS NOT NULL OR mode IS NOT NULL OR wallet_id IS NOT NULL
        OR merchant_acquirer_account_id IS NOT NULL OR provider_reference IS NOT NULL OR confirmation_source IS NOT NULL)
        OR EXISTS (SELECT 1 FROM public.settlement_lines WHERE posting_transaction_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Confirmed settlement metadata exists; rollback refuses to discard it' USING ERRCODE = '23514';
      END IF;
    END $$;
    DROP TRIGGER settlements_posting_consistent ON public.settlements;
    DROP TRIGGER settlement_lines_posting_consistent ON public.settlement_lines;
    DROP TRIGGER ledger_settlement_posting_consistent ON public.ledger_transactions;
    DROP TRIGGER ledger_entries_settlement_posting_consistent ON public.ledger_entries;
    DROP TRIGGER settlements_guard_confirmation ON public.settlements;
    DROP TRIGGER settlement_lines_guard_confirmation ON public.settlement_lines;
    DROP TRIGGER settlements_no_truncate ON public.settlements;
    DROP TRIGGER settlement_lines_no_truncate ON public.settlement_lines;
    DROP FUNCTION public.settlements_check_posting(), public.settlements_guard_confirmation() RESTRICT;
    DROP INDEX public.settlement_lines_payment_once_key;
    DROP INDEX public.settlements_provider_reference_key;
    DROP INDEX public.settlements_merchant_mode_created_idx;
    ALTER TABLE public.settlement_lines DROP CONSTRAINT settlement_lines_journal_payment_fk, DROP COLUMN posting_transaction_id;
    ALTER TABLE public.ledger_transactions DROP CONSTRAINT ledger_transactions_settlement_payment_key;
    ALTER TABLE public.settlements DROP CONSTRAINT settlements_wallet_partner_context_fk,
      DROP CONSTRAINT settlements_partner_account_context_fk, DROP CONSTRAINT settlements_request_hash_format,
      DROP COLUMN mode, DROP COLUMN wallet_id, DROP COLUMN merchant_acquirer_account_id,
      DROP COLUMN provider_reference, DROP COLUMN confirmation_source, DROP COLUMN request_hash;
  `)
    .execute(db);
}
