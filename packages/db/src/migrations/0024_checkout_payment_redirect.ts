import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0024_checkout_payment_redirect.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.checkout_sessions IN ACCESS EXCLUSIVE MODE;
    DO $migration$
    BEGIN
      IF EXISTS (SELECT 1 FROM public.checkout_sessions WHERE payment_redirect_encrypted IS NOT NULL) THEN
        RAISE EXCEPTION 'Cannot discard recorded checkout payment redirects' USING ERRCODE = '55000';
      END IF;
    END;
    $migration$;
    DROP TRIGGER checkout_sessions_preserve_redirect ON public.checkout_sessions;
    DROP FUNCTION public.checkout_sessions_preserve_redirect();
    ALTER TABLE public.checkout_sessions DROP CONSTRAINT checkout_sessions_redirect_payment_check,
      DROP COLUMN payment_redirect_encrypted;
  `)
    .execute(db);
}
