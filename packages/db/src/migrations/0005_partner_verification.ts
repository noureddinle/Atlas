import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0005_partner_verification.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    LOCK TABLE public.merchant_verifications IN ACCESS EXCLUSIVE MODE;

    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM public.merchant_verifications) THEN
        RAISE EXCEPTION 'Partner verification records exist; rollback refuses to discard them'
          USING ERRCODE = '23514';
      END IF;
    END $$;

    DROP TABLE public.merchant_verifications RESTRICT;
    DROP TYPE public.verification_status, public.verification_method RESTRICT;

    -- Restore the prior empty schema solely for migration rollback.
    CREATE TYPE public.document_type AS ENUM (
      'national_id_front', 'national_id_back', 'ae_card', 'rib',
      'rc_extract', 'statuts', 'ice_certificate'
    );
    CREATE TYPE public.document_status AS ENUM (
      'uploaded', 'ai_checking', 'ai_passed', 'ai_flagged', 'approved', 'rejected'
    );

    CREATE TABLE public.kyc_documents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
      type public.document_type NOT NULL,
      status public.document_status NOT NULL DEFAULT 'uploaded',
      storage_key TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      ai_model TEXT,
      ai_result JSONB,
      ai_confidence NUMERIC(4,3),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)
    .execute(db);
}
