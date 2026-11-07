import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0007_bank_account_verification.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.bank_accounts, public.bank_account_verifications
      IN ACCESS EXCLUSIVE MODE;

    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM public.bank_account_verifications) THEN
        RAISE EXCEPTION 'Bank verification records exist; rollback refuses to discard them'
          USING ERRCODE = '23514';
      END IF;
      IF EXISTS (SELECT 1 FROM public.bank_accounts WHERE disabled_at IS NOT NULL) THEN
        RAISE EXCEPTION 'Disabled bank accounts exist; rollback refuses to reactivate them'
          USING ERRCODE = '23514';
      END IF;
    END $$;

    DROP TRIGGER bank_accounts_preserve_identity ON public.bank_accounts;
    DROP FUNCTION public.bank_accounts_preserve_identity() RESTRICT;
    DROP TABLE public.bank_account_verifications RESTRICT;
    DROP TYPE public.bank_verification_method RESTRICT;
    DROP INDEX public.bank_accounts_merchant_created_idx;
    DROP INDEX public.bank_accounts_one_active_default_idx;

    ALTER TABLE public.bank_accounts
      DROP CONSTRAINT bank_accounts_default_requires_active,
      DROP COLUMN disabled_at,
      DROP COLUMN updated_at,
      ALTER COLUMN is_default SET DEFAULT true;

    COMMENT ON COLUMN public.bank_accounts.verified IS NULL;
  `)
    .execute(db);
}
