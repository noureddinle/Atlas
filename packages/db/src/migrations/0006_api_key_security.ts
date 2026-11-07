import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0006_api_key_security.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.api_keys IN ACCESS EXCLUSIVE MODE;

    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM public.api_keys
        WHERE cardinality(permissions) > 0
          OR expires_at IS NOT NULL
          OR label <> 'API key'
      ) THEN
        RAISE EXCEPTION 'API key security metadata exists; rollback refuses to discard it'
          USING ERRCODE = '23514';
      END IF;
    END $$;

    DROP INDEX public.api_keys_unrevoked_expiry_idx;
    DROP INDEX public.api_keys_merchant_mode_created_idx;

    ALTER TABLE public.api_keys
      DROP CONSTRAINT api_keys_granted_permissions_require_expiry,
      DROP CONSTRAINT api_keys_expiry_after_creation,
      DROP CONSTRAINT api_keys_permissions_no_null_elements,
      DROP CONSTRAINT api_keys_label_present,
      DROP COLUMN expires_at,
      DROP COLUMN permissions,
      DROP COLUMN label;

    DROP TYPE public.api_key_permission RESTRICT;
  `)
    .execute(db);
}
