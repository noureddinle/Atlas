import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL(
      "../../sql/0023_checkout_wallet_binding.sql",
      import.meta.url,
    ),
    "utf8",
  );

  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql.raw(`
    LOCK TABLE public.checkout_sessions IN ACCESS EXCLUSIVE MODE;

    DO $migration$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM public.checkout_sessions
        WHERE wallet_id IS NOT NULL AND payment_id IS NULL
      ) THEN
        RAISE EXCEPTION
          'Cannot roll back while checkout wallets cannot be recovered from payments'
          USING ERRCODE = '55000';
      END IF;
    END;
    $migration$;

    DROP TRIGGER checkout_sessions_preserve_wallet
      ON public.checkout_sessions;

    DROP FUNCTION public.checkout_sessions_preserve_wallet();

    ALTER TABLE public.checkout_sessions
      DROP CONSTRAINT checkout_sessions_payment_wallet_fk,
      DROP CONSTRAINT checkout_sessions_wallet_context_fk,
      DROP COLUMN wallet_id;

    ALTER TABLE public.payments
      DROP CONSTRAINT payments_checkout_wallet_key;
  `).execute(db);
}