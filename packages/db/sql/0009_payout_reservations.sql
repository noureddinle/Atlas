-- Apply transactionally. Do not infer routing or reservations for legacy rows.
LOCK TABLE public.payouts, public.bank_account_verifications,
    public.merchant_acquirer_accounts, public.ledger_transactions, public.ledger_entries
    IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.bank_account_verifications
    ADD CONSTRAINT bank_verifications_payout_context_key
        UNIQUE (id, bank_account_id, merchant_id, acquirer_id, mode);
ALTER TABLE public.merchant_acquirer_accounts
    ADD CONSTRAINT merchant_acquirer_accounts_payout_context_key
        UNIQUE (id, merchant_id, acquirer_id, mode);
ALTER TABLE public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_payout_context_key
        UNIQUE (id, merchant_id, mode, payout_id);

ALTER TABLE public.payouts
    ADD COLUMN acquirer_id SMALLINT REFERENCES public.acquirers(id),
    ADD COLUMN merchant_acquirer_account_id UUID,
    ADD COLUMN bank_verification_id UUID,
    ADD COLUMN reservation_transaction_id UUID UNIQUE,
    ADD COLUMN completion_transaction_id UUID UNIQUE,
    ADD COLUMN request_hash TEXT,
    ADD CONSTRAINT payouts_request_hash_format
        CHECK (request_hash IS NULL OR request_hash ~ '^[a-f0-9]{64}$'),
    ADD CONSTRAINT payouts_total_within_bigint
        CHECK (amount_minor::numeric + fee_minor::numeric <= 9223372036854775807),
    ADD CONSTRAINT payouts_partner_account_context_fk
        FOREIGN KEY (merchant_acquirer_account_id, merchant_id, acquirer_id, mode)
        REFERENCES public.merchant_acquirer_accounts (id, merchant_id, acquirer_id, mode),
    ADD CONSTRAINT payouts_bank_verification_context_fk
        FOREIGN KEY (bank_verification_id, bank_account_id, merchant_id, acquirer_id, mode)
        REFERENCES public.bank_account_verifications (id, bank_account_id, merchant_id, acquirer_id, mode),
    ADD CONSTRAINT payouts_reservation_context_fk
        FOREIGN KEY (reservation_transaction_id, merchant_id, mode, id)
        REFERENCES public.ledger_transactions (id, merchant_id, mode, payout_id)
        DEFERRABLE INITIALLY DEFERRED,
    ADD CONSTRAINT payouts_completion_context_fk
        FOREIGN KEY (completion_transaction_id, merchant_id, mode, id)
        REFERENCES public.ledger_transactions (id, merchant_id, mode, payout_id)
        DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX payouts_merchant_mode_requested_idx
    ON public.payouts (merchant_id, mode, requested_at DESC, id DESC);

CREATE FUNCTION public.payouts_preserve_intent()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.request_hash IS NULL OR NEW.acquirer_id IS NULL
            OR NEW.merchant_acquirer_account_id IS NULL OR NEW.bank_verification_id IS NULL THEN
            RAISE EXCEPTION 'New payouts require routing, verification and request metadata'
                USING ERRCODE = '23514';
        END IF;
        IF NEW.status <> 'requested' OR NEW.partner_ref IS NOT NULL OR NEW.paid_at IS NOT NULL THEN
            RAISE EXCEPTION 'New payouts must start as unsent requests' USING ERRCODE = '23514';
        END IF;
        NEW.requested_at := statement_timestamp();
        NEW.updated_at := statement_timestamp();
        RETURN NEW;
    END IF;

    IF ROW(NEW.id, NEW.merchant_id, NEW.wallet_id, NEW.bank_account_id, NEW.mode,
           NEW.currency, NEW.amount_minor, NEW.fee_minor, NEW.idempotency_key,
           NEW.acquirer_id, NEW.merchant_acquirer_account_id, NEW.bank_verification_id,
           NEW.request_hash, NEW.requested_at)
       IS DISTINCT FROM
       ROW(OLD.id, OLD.merchant_id, OLD.wallet_id, OLD.bank_account_id, OLD.mode,
           OLD.currency, OLD.amount_minor, OLD.fee_minor, OLD.idempotency_key,
           OLD.acquirer_id, OLD.merchant_acquirer_account_id, OLD.bank_verification_id,
           OLD.request_hash, OLD.requested_at) THEN
        RAISE EXCEPTION 'Payout intent and destination are immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.reservation_transaction_id IS NOT NULL
        AND NEW.reservation_transaction_id IS DISTINCT FROM OLD.reservation_transaction_id THEN
        RAISE EXCEPTION 'Payout reservation reference is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.completion_transaction_id IS NOT NULL
        AND NEW.completion_transaction_id IS DISTINCT FROM OLD.completion_transaction_id THEN
        RAISE EXCEPTION 'Payout completion reference is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.partner_ref IS NOT NULL AND NEW.partner_ref IS DISTINCT FROM OLD.partner_ref THEN
        RAISE EXCEPTION 'Payout partner reference is immutable' USING ERRCODE = '23514';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
        (OLD.status = 'requested' AND NEW.status IN ('processing', 'failed', 'canceled')) OR
        (OLD.status = 'processing' AND NEW.status IN ('paid', 'failed'))
    ) THEN
        RAISE EXCEPTION 'Invalid payout status transition' USING ERRCODE = '23514';
    END IF;
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END $$;

CREATE TRIGGER payouts_preserve_intent
    BEFORE INSERT OR UPDATE ON public.payouts
    FOR EACH ROW EXECUTE FUNCTION public.payouts_preserve_intent();

CREATE FUNCTION public.payouts_check_reservation()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    target_id UUID;
    journal public.ledger_transactions%ROWTYPE;
    payout public.payouts%ROWTYPE;
    total NUMERIC;
    matching_entries BIGINT;
    entry_count BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'payouts' THEN
        target_id := NEW.id;
    ELSE
        IF TG_TABLE_NAME = 'ledger_entries' THEN
            SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
        ELSE
            journal := NEW;
        END IF;
        target_id := journal.payout_id;
        IF target_id IS NULL AND journal.reversal_of IS NOT NULL THEN
            SELECT payout_id INTO target_id FROM public.ledger_transactions WHERE id = journal.reversal_of;
        END IF;
    END IF;
    IF target_id IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO payout FROM public.payouts WHERE id = target_id;
    IF NOT FOUND OR payout.request_hash IS NULL THEN RETURN NULL; END IF;

    IF payout.reservation_transaction_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.ledger_transactions
        WHERE id = payout.reservation_transaction_id AND payout_id = payout.id
          AND merchant_id = payout.merchant_id AND mode = payout.mode AND type = 'payout_requested'
    ) THEN
        RAISE EXCEPTION 'Payout requires its own reservation journal' USING ERRCODE = '23514';
    END IF;

    total := payout.amount_minor::numeric + payout.fee_minor::numeric;
    SELECT COUNT(*), COUNT(*) FILTER (
        WHERE e.currency = payout.currency AND e.amount_minor::numeric = total
          AND a.wallet_id = payout.wallet_id AND a.mode = payout.mode AND a.currency = payout.currency
          AND a.normal_balance = 'credit' AND NOT a.allow_negative
          AND ((a.type = 'merchant_available' AND e.direction = 'debit')
            OR (a.type = 'merchant_reserved' AND e.direction = 'credit'))
    ) INTO entry_count, matching_entries
    FROM public.ledger_entries AS e JOIN public.ledger_accounts AS a ON a.id = e.account_id
    WHERE e.transaction_id = payout.reservation_transaction_id;
    IF entry_count <> 2 OR matching_entries <> 2 THEN
        RAISE EXCEPTION 'Payout reservation must move the exact total from available to reserved'
            USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.ledger_transactions
        WHERE payout_id = payout.id AND type = 'payout_requested'
          AND id <> payout.reservation_transaction_id
    ) THEN
        RAISE EXCEPTION 'Payout cannot have another reservation journal' USING ERRCODE = '23514';
    END IF;

    IF payout.status IN ('requested', 'processing') THEN
        IF payout.completion_transaction_id IS NOT NULL OR EXISTS (
            SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.reservation_transaction_id
        ) THEN
            RAISE EXCEPTION 'Active payout reservation cannot be released' USING ERRCODE = '23514';
        END IF;
    ELSIF payout.status IN ('failed', 'canceled') THEN
        IF payout.completion_transaction_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.ledger_transactions
            WHERE id = payout.completion_transaction_id AND payout_id = payout.id
              AND reversal_of = payout.reservation_transaction_id
        ) THEN
            RAISE EXCEPTION 'Released payout requires an exact reversal of its reservation'
                USING ERRCODE = '23514';
        END IF;
    ELSE
        IF payout.paid_at IS NULL OR payout.partner_ref IS NULL OR payout.completion_transaction_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.ledger_transactions
            WHERE id = payout.completion_transaction_id AND payout_id = payout.id AND type = 'payout_paid'
        ) THEN
            RAISE EXCEPTION 'Paid payout requires partner confirmation and a completion journal'
                USING ERRCODE = '23514';
        END IF;
        IF EXISTS (SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.reservation_transaction_id) THEN
            RAISE EXCEPTION 'Paid payout reservation cannot also be reversed' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF payout.completion_transaction_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.completion_transaction_id
    ) THEN
        RAISE EXCEPTION 'Payout completion cannot be reversed independently' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER payouts_reservation_consistent
    AFTER INSERT OR UPDATE ON public.payouts DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.payouts_check_reservation();
CREATE CONSTRAINT TRIGGER ledger_payout_reservation_consistent
    AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.payouts_check_reservation();
CREATE CONSTRAINT TRIGGER ledger_entries_payout_reservation_consistent
    AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.payouts_check_reservation();
