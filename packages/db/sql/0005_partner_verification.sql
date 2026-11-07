-- Apply transactionally through the migration runner.
-- Verification occurs at the licensed partner. Store results, never documents.

LOCK TABLE public.kyc_documents IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.kyc_documents) THEN
        RAISE EXCEPTION 'Document records exist; migration refuses to discard them'
            USING ERRCODE = '23514';
    END IF;
END $$;

CREATE TYPE public.verification_method AS ENUM ('mon_eid', 'partner_kyc');
CREATE TYPE public.verification_status AS ENUM ('pending', 'verified', 'rejected', 'expired');

CREATE TABLE public.merchant_verifications (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id         UUID NOT NULL REFERENCES public.merchants(id),
    acquirer_id         SMALLINT NOT NULL REFERENCES public.acquirers(id),
    mode                public.env_mode NOT NULL,
    method              public.verification_method NOT NULL,
    provider_reference  TEXT NOT NULL,
    status              public.verification_status NOT NULL DEFAULT 'pending',
    level               public.wallet_tier,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT merchant_verifications_provider_reference_key
        UNIQUE (acquirer_id, mode, provider_reference),
    CONSTRAINT merchant_verifications_provider_reference_present
        CHECK (length(btrim(provider_reference)) > 0),
    CONSTRAINT merchant_verifications_level_matches_status
        CHECK ((status = 'verified') = (level IS NOT NULL))
);

CREATE INDEX merchant_verifications_merchant_mode_idx
    ON public.merchant_verifications (merchant_id, mode, created_at DESC, id DESC);

DROP TABLE public.kyc_documents RESTRICT;
DROP TYPE public.document_status, public.document_type RESTRICT;
