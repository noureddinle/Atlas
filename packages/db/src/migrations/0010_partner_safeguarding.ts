import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0010_partner_safeguarding.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.wallets, public.ledger_accounts, public.ledger_transactions,
      public.ledger_entries IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM public.ledger_accounts WHERE acquirer_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Partner ledger accounts exist; rollback refuses to discard their identity'
          USING ERRCODE = '23514';
      END IF;
    END $$;
    DROP TRIGGER ledger_entries_partner_context ON public.ledger_entries;
    DROP TRIGGER ledger_accounts_require_safeguard_partner ON public.ledger_accounts;
    DROP TRIGGER wallets_preserve_partner ON public.wallets;
    DROP FUNCTION public.ledger_check_partner_context(),
      public.ledger_require_safeguard_partner(), public.wallet_preserve_partner() RESTRICT;
    ALTER TABLE public.ledger_accounts
      DROP CONSTRAINT ledger_accounts_partner_context_key,
      DROP CONSTRAINT ledger_accounts_partner_scope,
      DROP COLUMN acquirer_id;
  `)
    .execute(db);
}
