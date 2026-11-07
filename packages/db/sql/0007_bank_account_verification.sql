-- Apply transactionally through the migration runner.
-- Bank ownership checks occur at the licensed partner; no documents are stored.

LOCK TABLE public.bank_accounts IN ACCESS EXCLUSIVE MODE;

-- Do not silently choose which existing account should receive withdrawals.
DO $$
BEGIN
    IF EXISTS (
        SELECT merchant_id
        FROM public.bank_accounts
        WHERE is_default
        GROUP BY merchant_id
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Multiple default bank accounts exist; select defaults before migrating'
            USING ERRCODE = '23514';
    END IF;
END $$;

ALTER TABLE public.bank_accounts
    ADD COLUMN disabled_at TIMESTAMPTZ,
    ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ALTER COLUMN is_default SET DEFAULT false,
    ADD CONSTRAINT bank_accounts_default_requires_active
        CHECK (NOT is_default OR disabled_at IS NULL);

CREATE UNIQUE INDEX bank_accounts_one_active_default_idx
    ON public.bank_accounts (merchant_id)
    WHERE is_default AND disabled_at IS NULL;

CREATE INDEX bank_accounts_merchant_created_idx
    ON public.bank_accounts (merchant_id, created_at DESC, id DESC);

CREATE TYPE public.bank_verification_method AS ENUM ('name_check', 'test_transfer');

CREATE TABLE public.bank_account_verifications (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bank_account_id     UUID NOT NULL,
    merchant_id         UUID NOT NULL,
    acquirer_id         SMALLINT NOT NULL REFERENCES public.acquirers(id),
    mode                public.env_mode NOT NULL,
    method              public.bank_verification_method NOT NULL,
    provider_reference  TEXT NOT NULL,
    status              public.verification_status NOT NULL DEFAULT 'pending',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT bank_account_verifications_account_owner_fk
        FOREIGN KEY (bank_account_id, merchant_id)
        REFERENCES public.bank_accounts (id, merchant_id) ON DELETE RESTRICT,
    CONSTRAINT bank_account_verifications_provider_reference_key
        UNIQUE (acquirer_id, mode, provider_reference),
    CONSTRAINT bank_account_verifications_reference_present
        CHECK (length(btrim(provider_reference)) > 0)
);

CREATE INDEX bank_account_verifications_account_context_idx
    ON public.bank_account_verifications
        (bank_account_id, merchant_id, acquirer_id, mode, created_at DESC, id DESC);

-- Changing destination identity requires a new account and partner check.
-- Re-encryption is an explicit maintenance operation, not a profile update.
CREATE FUNCTION public.bank_accounts_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF ROW(NEW.id, NEW.merchant_id, NEW.holder_name, NEW.rib_encrypted, NEW.rib_last4)
        IS DISTINCT FROM ROW(OLD.id, OLD.merchant_id, OLD.holder_name, OLD.rib_encrypted, OLD.rib_last4)
    THEN
        RAISE EXCEPTION 'Bank destination identity is immutable; register a new account'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END $$;

CREATE TRIGGER bank_accounts_preserve_identity
    BEFORE UPDATE ON public.bank_accounts
    FOR EACH ROW EXECUTE FUNCTION public.bank_accounts_preserve_identity();

COMMENT ON COLUMN public.bank_accounts.verified IS
    '@deprecated Legacy flag only. Payout eligibility requires a matching partner/mode bank_account_verifications result and an active account.';
