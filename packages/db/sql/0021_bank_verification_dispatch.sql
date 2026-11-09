LOCK TABLE public.bank_account_verifications
    IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.bank_account_verifications
    ALTER COLUMN provider_reference DROP NOT NULL,
    ADD COLUMN merchant_acquirer_account_id UUID,
    ADD COLUMN dispatch_started_at TIMESTAMPTZ,

    ADD CONSTRAINT bank_verifications_dispatch_partner_fk
        FOREIGN KEY (
            merchant_acquirer_account_id,
            merchant_id,
            acquirer_id,
            mode
        )
        REFERENCES public.merchant_acquirer_accounts (
            id,
            merchant_id,
            acquirer_id,
            mode
        ),

    ADD CONSTRAINT bank_verifications_dispatch_context_check
        CHECK (
            (
                merchant_acquirer_account_id IS NULL
                AND provider_reference IS NOT NULL
                AND dispatch_started_at IS NULL
            )
            OR
            (
                merchant_acquirer_account_id IS NOT NULL
                AND (
                    (
                        provider_reference IS NULL
                        AND status = 'pending'
                    )
                    OR
                    (
                        provider_reference IS NOT NULL
                        AND dispatch_started_at IS NOT NULL
                    )
                )
            )
        );

CREATE INDEX bank_verifications_queued_idx
    ON public.bank_account_verifications (created_at, id)
    WHERE provider_reference IS NULL
        AND dispatch_started_at IS NULL;

CREATE INDEX bank_verifications_recovery_idx
    ON public.bank_account_verifications (dispatch_started_at, id)
    WHERE provider_reference IS NULL
        AND dispatch_started_at IS NOT NULL;

CREATE FUNCTION public.bank_verifications_preserve_dispatch()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
    IF ROW(
        NEW.id,
        NEW.bank_account_id,
        NEW.merchant_id,
        NEW.acquirer_id,
        NEW.mode,
        NEW.method,
        NEW.merchant_acquirer_account_id,
        NEW.created_at
    ) IS DISTINCT FROM ROW(
        OLD.id,
        OLD.bank_account_id,
        OLD.merchant_id,
        OLD.acquirer_id,
        OLD.mode,
        OLD.method,
        OLD.merchant_acquirer_account_id,
        OLD.created_at
    ) THEN
        RAISE EXCEPTION
            'Bank verification identity and routing are immutable'
            USING ERRCODE = '23514';
    END IF;

    IF OLD.provider_reference IS NOT NULL
        AND NEW.provider_reference
            IS DISTINCT FROM OLD.provider_reference
    THEN
        RAISE EXCEPTION
            'Partner verification reference is immutable'
            USING ERRCODE = '23514';
    END IF;

    IF OLD.dispatch_started_at IS NOT NULL THEN
        IF NEW.dispatch_started_at
            IS DISTINCT FROM OLD.dispatch_started_at
        THEN
            RAISE EXCEPTION
                'Bank verification dispatch cannot be reset'
                USING ERRCODE = '23514';
        END IF;
    ELSIF NEW.dispatch_started_at IS NOT NULL THEN
        IF OLD.merchant_acquirer_account_id IS NULL
            OR OLD.provider_reference IS NOT NULL
            OR NEW.provider_reference IS NOT NULL
        THEN
            RAISE EXCEPTION
                'Dispatch must be claimed before binding a partner reference'
                USING ERRCODE = '23514';
        END IF;

        NEW.dispatch_started_at := statement_timestamp();
    END IF;

    IF OLD.provider_reference IS NULL
        AND NEW.provider_reference IS NOT NULL
        AND OLD.dispatch_started_at IS NULL
    THEN
        RAISE EXCEPTION
            'Bank verification has not been claimed for dispatch'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$function$;

CREATE TRIGGER bank_verifications_preserve_dispatch
    BEFORE UPDATE ON public.bank_account_verifications
    FOR EACH ROW
    EXECUTE FUNCTION public.bank_verifications_preserve_dispatch();