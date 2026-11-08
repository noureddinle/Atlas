import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0012_payment_requests.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.wallets, public.payment_links, public.payments, public.payment_events IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM public.payments WHERE request_hash IS NOT NULL OR idempotency_key IS NOT NULL
        OR wallet_id IS NOT NULL OR merchant_acquirer_account_id IS NOT NULL OR pending_at IS NOT NULL)
        OR EXISTS (SELECT 1 FROM public.payment_events WHERE payment_version IS NOT NULL) THEN
        RAISE EXCEPTION 'Payment request/history metadata exists; rollback refuses to discard it' USING ERRCODE = '23514';
      END IF;
    END $$;
    DROP TRIGGER payments_history_consistent ON public.payments;
    DROP TRIGGER payment_events_history_consistent ON public.payment_events;
    DROP TRIGGER payments_preserve_request ON public.payments;
    DROP TRIGGER payment_events_no_update_delete ON public.payment_events;
    DROP TRIGGER payment_events_no_truncate ON public.payment_events;
    DROP TRIGGER payments_no_truncate ON public.payments;
    DROP FUNCTION public.payments_check_history(), public.payments_preserve_request(), public.payment_reject_history_mutation() RESTRICT;
    DROP INDEX public.payments_request_idempotency_key;
    DROP INDEX public.payments_merchant_mode_created_idx;
    ALTER TABLE public.payment_events DROP CONSTRAINT payment_events_payment_version_key,
      DROP CONSTRAINT payment_events_version_nonnegative, DROP COLUMN payment_version;
    ALTER TABLE public.payments DROP CONSTRAINT payments_wallet_partner_context_fk,
      DROP CONSTRAINT payments_partner_account_context_fk, DROP CONSTRAINT payments_link_owner_context_fk,
      DROP CONSTRAINT payments_request_hash_format,
      DROP COLUMN pending_at, DROP COLUMN request_hash, DROP COLUMN idempotency_key,
      DROP COLUMN merchant_acquirer_account_id, DROP COLUMN wallet_id;
    ALTER TABLE public.payment_links DROP CONSTRAINT payment_links_owner_context_key;
    ALTER TABLE public.wallets DROP CONSTRAINT wallets_payment_partner_context_key;
  `)
    .execute(db);
}
