import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0025_callback_snapshots.sql", import.meta.url),
    "utf8",
  );

  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.payment_provider_callbacks
      IN ACCESS EXCLUSIVE MODE;

    DO $migration$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM public.payment_provider_callbacks
        WHERE normalized_payload IS NOT NULL
           OR body_sha256 IS NOT NULL
           OR body_bytes IS NOT NULL
      ) THEN
        RAISE EXCEPTION
          'Cannot discard normalized callback snapshots or request metadata'
          USING ERRCODE = '55000';
      END IF;
    END;
    $migration$;

    ALTER TABLE public.payment_provider_callbacks
      DROP CONSTRAINT payment_provider_callbacks_body_storage_check,
      DROP CONSTRAINT payment_provider_callbacks_normalized_payload_check,
      DROP CONSTRAINT payment_provider_callbacks_body_metadata_check,
      DROP COLUMN normalized_payload,
      DROP COLUMN body_sha256,
      DROP COLUMN body_bytes,
      ALTER COLUMN raw_body DROP DEFAULT;
  `)
    .execute(db);
}
