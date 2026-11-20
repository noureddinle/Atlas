import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0003_ledger_integrity.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.bank_accounts, public.wallets, public.ledger_accounts,
      public.ledger_transactions, public.ledger_entries, public.payouts
      IN SHARE ROW EXCLUSIVE MODE;

    DROP TRIGGER ledger_transactions_balanced ON public.ledger_transactions;
    DROP TRIGGER ledger_transactions_no_update_delete ON public.ledger_transactions;
    DROP TRIGGER ledger_accounts_no_update ON public.ledger_accounts;
    DROP TRIGGER wallets_preserve_identity ON public.wallets;

    DROP FUNCTION public.ledger_reject_mutation(),
      public.wallet_preserve_identity() RESTRICT;

    ALTER TABLE public.payouts
      DROP CONSTRAINT payouts_wallet_context_fk,
      DROP CONSTRAINT payouts_bank_account_owner_fk;

    ALTER TABLE public.ledger_accounts
      DROP CONSTRAINT ledger_accounts_wallet_context_fk;

    ALTER TABLE public.wallets
      DROP CONSTRAINT wallets_id_mode_currency_key,
      DROP CONSTRAINT wallets_id_merchant_mode_currency_key;

    ALTER TABLE public.bank_accounts
      DROP CONSTRAINT bank_accounts_id_merchant_key;

    DROP INDEX public.payouts_bank_account_owner_idx;

    -- Restore the posting and balancing functions from migration 0002.
    CREATE OR REPLACE FUNCTION public.ledger_apply_entry()
    RETURNS trigger
    LANGUAGE plpgsql AS $$
    DECLARE
      acc    public.ledger_accounts%ROWTYPE;
      delta  BIGINT;
      newbal BIGINT;
    BEGIN
      SELECT * INTO acc FROM public.ledger_accounts WHERE id = NEW.account_id;

      IF acc.currency <> NEW.currency THEN
        RAISE EXCEPTION 'currency mismatch on account %', acc.code;
      END IF;

      delta := CASE
        WHEN acc.normal_balance::text = NEW.direction::text THEN NEW.amount_minor
        ELSE -NEW.amount_minor
      END;

      INSERT INTO public.account_balances (account_id, balance_minor, updated_at)
      VALUES (NEW.account_id, delta, now())
      ON CONFLICT (account_id) DO UPDATE
        SET balance_minor = account_balances.balance_minor + EXCLUDED.balance_minor,
            updated_at = now()
      RETURNING balance_minor INTO newbal;

      IF newbal < 0 AND NOT acc.allow_negative THEN
        RAISE EXCEPTION 'insufficient balance on account % (would be %)', acc.code, newbal;
      END IF;

      RETURN NEW;
    END $$;

    CREATE OR REPLACE FUNCTION public.ledger_check_balanced()
    RETURNS trigger
    LANGUAGE plpgsql AS $$
    DECLARE
      diff BIGINT;
      n    INT;
    BEGIN
      SELECT COALESCE(SUM(
          CASE WHEN direction = 'debit' THEN amount_minor ELSE -amount_minor END
        ), 0), COUNT(*)
        INTO diff, n
        FROM public.ledger_entries
        WHERE transaction_id = NEW.transaction_id;

      IF n < 2 OR diff <> 0 THEN
        RAISE EXCEPTION 'ledger transaction % is unbalanced (entries=%, debit-credit=%)',
          NEW.transaction_id, n, diff;
      END IF;

      RETURN NULL;
    END $$;
  `)
    .execute(db);
}
