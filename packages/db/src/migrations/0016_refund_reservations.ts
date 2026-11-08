import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(await readFile(new URL("../../sql/0016_refund_reservations.sql", import.meta.url), "utf8"))
    .execute(db);
}
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.payments, public.refunds, public.ledger_transactions, public.ledger_entries IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM public.refunds WHERE request_hash IS NOT NULL OR merchant_id IS NOT NULL OR mode IS NOT NULL
        OR currency IS NOT NULL OR acquirer_id IS NOT NULL OR wallet_id IS NOT NULL OR merchant_acquirer_account_id IS NOT NULL
        OR idempotency_key IS NOT NULL OR reservation_transaction_id IS NOT NULL OR completion_transaction_id IS NOT NULL
        OR status::text IN ('requested', 'processing', 'canceled')) THEN
        RAISE EXCEPTION 'Refund reservation metadata exists; rollback refuses to discard it' USING ERRCODE = '23514';
      END IF;
    END $$;
    DROP TRIGGER refunds_reservation_consistent ON public.refunds;
    DROP TRIGGER payments_refund_reservation_consistent ON public.payments;
    DROP TRIGGER ledger_refund_reservation_consistent ON public.ledger_transactions;
    DROP TRIGGER ledger_entries_refund_reservation_consistent ON public.ledger_entries;
    DROP TRIGGER refunds_preserve_request ON public.refunds;
    DROP TRIGGER refunds_no_truncate ON public.refunds;
    DROP FUNCTION public.refunds_check_reservation(), public.refunds_preserve_request() RESTRICT;
    DROP INDEX public.refunds_request_key;
    DROP INDEX public.refunds_payment_idx;
    DROP INDEX public.refunds_merchant_mode_created_idx;
    ALTER TABLE public.refunds DROP CONSTRAINT refunds_payment_context_fk,
      DROP CONSTRAINT refunds_reservation_context_fk, DROP CONSTRAINT refunds_completion_context_fk,
      DROP CONSTRAINT refunds_request_hash_format,
      DROP COLUMN merchant_id, DROP COLUMN mode, DROP COLUMN currency, DROP COLUMN acquirer_id,
      DROP COLUMN wallet_id, DROP COLUMN merchant_acquirer_account_id, DROP COLUMN idempotency_key,
      DROP COLUMN request_hash, DROP COLUMN reservation_transaction_id, DROP COLUMN completion_transaction_id;
    ALTER TABLE public.ledger_transactions DROP CONSTRAINT ledger_transactions_refund_context_key;
    ALTER TABLE public.payments DROP CONSTRAINT payments_refund_context_key;
  `)
    .execute(db);
  // Additive enum labels remain after rollback. Removing labels would require
  // recreating a shared type; no historical data or shared type is rewritten.
}
