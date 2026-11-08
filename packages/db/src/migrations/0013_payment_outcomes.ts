import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

function originalFunction(source: string, name: string): string {
  const start = source.indexOf(`CREATE FUNCTION public.${name}(`);
  const end = source.indexOf("END $$;", start);
  if (start < 0 || end < 0) throw new Error("Original migration function is missing");
  return source
    .slice(start, end + "END $$;".length)
    .replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION");
}
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(await readFile(new URL("../../sql/0013_payment_outcomes.sql", import.meta.url), "utf8"))
    .execute(db);
}
export async function down(db: Kysely<unknown>): Promise<void> {
  const requests = await readFile(
    new URL("../../sql/0012_payment_requests.sql", import.meta.url),
    "utf8",
  );
  const assets = await readFile(
    new URL("../../sql/0010_partner_safeguarding.sql", import.meta.url),
    "utf8",
  );
  const restore = [
    originalFunction(requests, "payments_preserve_request"),
    originalFunction(requests, "payments_check_history"),
    originalFunction(assets, "ledger_require_safeguard_partner"),
    originalFunction(assets, "ledger_check_partner_context"),
  ].join("\n");
  await sql
    .raw(`
    LOCK TABLE public.wallets, public.ledger_accounts, public.payments, public.payment_events,
      public.ledger_transactions, public.ledger_entries IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM public.payments WHERE capture_transaction_id IS NOT NULL OR confirmed_at IS NOT NULL OR outcome_source IS NOT NULL)
        OR EXISTS (SELECT 1 FROM public.ledger_accounts WHERE type = 'acquirer_receivable' AND acquirer_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Payment outcome/partner receivable metadata exists; rollback refuses to discard it' USING ERRCODE = '23514';
      END IF;
    END $$;
    DROP TRIGGER payments_capture_consistent ON public.payments;
    DROP TRIGGER ledger_payment_capture_consistent ON public.ledger_transactions;
    DROP TRIGGER ledger_entries_payment_capture_consistent ON public.ledger_entries;
    DROP FUNCTION public.payments_check_capture(), public.review_payment_capture(UUID) RESTRICT;
    ${restore}
    DROP FUNCTION public.payment_capacity_error(UUID, UUID, BIGINT, BOOLEAN) RESTRICT;
    DROP INDEX public.payments_partner_transaction_key;
    DROP INDEX public.payments_wallet_confirmed_idx;
    ALTER TABLE public.payments DROP CONSTRAINT payments_capture_context_fk,
      DROP CONSTRAINT payments_outcome_source,
      DROP COLUMN capture_transaction_id, DROP COLUMN confirmed_at, DROP COLUMN outcome_source;
    ALTER TABLE public.ledger_transactions DROP CONSTRAINT ledger_transactions_payment_context_key;
    ALTER TABLE public.ledger_accounts DROP CONSTRAINT ledger_accounts_partner_scope,
      ADD CONSTRAINT ledger_accounts_partner_scope CHECK (acquirer_id IS NULL OR (
        type = 'partner_safeguard' AND wallet_id IS NULL AND normal_balance = 'debit' AND NOT allow_negative
        AND code = 'partner:' || acquirer_id::text || ':safeguard:' || mode::text || ':' || currency::text));
  `)
    .execute(db);
}
