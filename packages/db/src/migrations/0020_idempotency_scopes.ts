import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0020_idempotency_scopes.sql", import.meta.url),
    "utf8",
  );

  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
      LOCK TABLE public.idempotency_keys IN ACCESS EXCLUSIVE MODE;

      DO $migration$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM public.idempotency_keys
          WHERE user_id IS NOT NULL
        ) THEN
          RAISE EXCEPTION
            'Cannot roll back while user-scoped idempotency records exist'
            USING ERRCODE = '55000';
        END IF;
      END;
      $migration$;

      DROP INDEX public.idempotency_keys_created_at_idx;

      ALTER TABLE public.idempotency_keys
          DROP CONSTRAINT idempotency_keys_pkey,
          DROP CONSTRAINT idempotency_keys_owner_check,
          DROP CONSTRAINT idempotency_keys_merchant_key,
          DROP CONSTRAINT idempotency_keys_user_key;

      ALTER TABLE public.idempotency_keys
          DROP COLUMN user_id,
          DROP COLUMN id,
          ALTER COLUMN merchant_id SET NOT NULL,
          ADD CONSTRAINT idempotency_keys_pkey
              PRIMARY KEY (merchant_id, key);
    `)
    .execute(db);
}
