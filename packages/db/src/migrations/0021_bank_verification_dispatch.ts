import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(
  db: Kysely<unknown>,
): Promise<void> {
  const source = await readFile(
    new URL(
      "../../sql/0021_bank_verification_dispatch.sql",
      import.meta.url,
    ),
    "utf8",
  );

  await sql.raw(source).execute(db);
}

export async function down(
  db: Kysely<unknown>,
): Promise<void> {
  await sql.raw(`
    LOCK TABLE public.bank_account_verifications
      IN ACCESS EXCLUSIVE MODE;

    DO $migration$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM public.bank_account_verifications
        WHERE merchant_acquirer_account_id IS NOT NULL
           OR dispatch_started_at IS NOT NULL
           OR provider_reference IS NULL
      ) THEN
        RAISE EXCEPTION
          'Cannot roll back while durable bank verification requests exist'
          USING ERRCODE = '55000';
      END IF;
    END;
    $migration$;

    DROP TRIGGER bank_verifications_preserve_dispatch
      ON public.bank_account_verifications;

    DROP FUNCTION public.bank_verifications_preserve_dispatch();

    DROP INDEX public.bank_verifications_queued_idx;
    DROP INDEX public.bank_verifications_recovery_idx;

    ALTER TABLE public.bank_account_verifications
      DROP CONSTRAINT bank_verifications_dispatch_partner_fk,
      DROP CONSTRAINT bank_verifications_dispatch_context_check,
      DROP COLUMN dispatch_started_at,
      DROP COLUMN merchant_acquirer_account_id,
      ALTER COLUMN provider_reference SET NOT NULL;
  `).execute(db);
}