import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0009_payout_reservations.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.payouts, public.bank_account_verifications,
      public.merchant_acquirer_accounts, public.ledger_transactions, public.ledger_entries
      IN ACCESS EXCLUSIVE MODE;
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM public.payouts WHERE request_hash IS NOT NULL
        OR acquirer_id IS NOT NULL OR merchant_acquirer_account_id IS NOT NULL
        OR bank_verification_id IS NOT NULL OR reservation_transaction_id IS NOT NULL
        OR completion_transaction_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Payout reservation metadata exists; rollback refuses to discard it'
          USING ERRCODE = '23514';
      END IF;
    END $$;
    DROP TRIGGER payouts_reservation_consistent ON public.payouts;
    DROP TRIGGER ledger_payout_reservation_consistent ON public.ledger_transactions;
    DROP TRIGGER ledger_entries_payout_reservation_consistent ON public.ledger_entries;
    DROP TRIGGER payouts_preserve_intent ON public.payouts;
    DROP FUNCTION public.payouts_check_reservation(), public.payouts_preserve_intent() RESTRICT;
    DROP INDEX public.payouts_merchant_mode_requested_idx;
    ALTER TABLE public.payouts
      DROP CONSTRAINT payouts_reservation_context_fk,
      DROP CONSTRAINT payouts_completion_context_fk,
      DROP CONSTRAINT payouts_partner_account_context_fk,
      DROP CONSTRAINT payouts_bank_verification_context_fk,
      DROP CONSTRAINT payouts_request_hash_format,
      DROP CONSTRAINT payouts_total_within_bigint,
      DROP COLUMN request_hash,
      DROP COLUMN completion_transaction_id,
      DROP COLUMN reservation_transaction_id,
      DROP COLUMN bank_verification_id,
      DROP COLUMN merchant_acquirer_account_id,
      DROP COLUMN acquirer_id;
    ALTER TABLE public.ledger_transactions DROP CONSTRAINT ledger_transactions_payout_context_key;
    ALTER TABLE public.merchant_acquirer_accounts DROP CONSTRAINT merchant_acquirer_accounts_payout_context_key;
    ALTER TABLE public.bank_account_verifications DROP CONSTRAINT bank_verifications_payout_context_key;
  `)
    .execute(db);
}
