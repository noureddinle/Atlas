-- Add processing history without inventing dispatches for existing rows.
LOCK TABLE public.payouts, public.ledger_transactions, public.ledger_entries IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.payouts ADD COLUMN processing_started_at TIMESTAMPTZ;

CREATE UNIQUE INDEX payouts_partner_transfer_ref_key
    ON public.payouts(acquirer_id, mode, partner_ref)
    WHERE request_hash IS NOT NULL AND partner_ref IS NOT NULL;

CREATE FUNCTION public.payouts_guard_processing()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.request_hash IS NULL THEN RETURN NEW; END IF;
    IF TG_OP = 'INSERT' THEN
        IF NEW.processing_started_at IS NOT NULL OR NEW.failure_reason IS NOT NULL THEN
            RAISE EXCEPTION 'New payout cannot contain processing or failure history' USING ERRCODE = '23514';
        END IF;
    ELSE
        IF OLD.status = 'requested' AND NEW.status = 'processing' THEN
            NEW.processing_started_at := statement_timestamp();
        ELSIF NEW.processing_started_at IS DISTINCT FROM OLD.processing_started_at THEN
            RAISE EXCEPTION 'Payout processing timestamp is immutable' USING ERRCODE = '23514';
        END IF;
        IF OLD.status IN ('paid', 'failed', 'canceled') AND
            ROW(NEW.partner_ref, NEW.paid_at, NEW.failure_reason, NEW.completion_transaction_id)
            IS DISTINCT FROM ROW(OLD.partner_ref, OLD.paid_at, OLD.failure_reason, OLD.completion_transaction_id) THEN
            RAISE EXCEPTION 'Payout terminal outcome is immutable' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF (NEW.partner_ref IS NOT NULL AND (NEW.partner_ref !~ '^[!-~]{1,255}$' OR NEW.status NOT IN ('processing', 'paid', 'failed')))
        OR (NEW.paid_at IS NOT NULL AND NEW.status <> 'paid')
        OR (NEW.failure_reason IS NOT NULL AND NEW.status <> 'failed') THEN
        RAISE EXCEPTION 'Payout outcome metadata does not match its state' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER payouts_guard_processing BEFORE INSERT OR UPDATE ON public.payouts
    FOR EACH ROW EXECUTE FUNCTION public.payouts_guard_processing();

-- Supplements 0009's exact reservation/reversal checks. Validates all entries
-- at commit, including callers that bypass the TypeScript repository.
CREATE FUNCTION public.payouts_check_completion()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    target_id UUID;
    journal public.ledger_transactions%ROWTYPE;
    payout public.payouts%ROWTYPE;
    entry_count BIGINT;
    reserved_count BIGINT;
    asset_count BIGINT;
    fee_count BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'payouts' THEN target_id := NEW.id;
    ELSE
        IF TG_TABLE_NAME = 'ledger_entries' THEN
            SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
        ELSE journal := NEW; END IF;
        target_id := journal.payout_id;
        IF target_id IS NULL AND journal.reversal_of IS NOT NULL THEN
            SELECT payout_id INTO target_id FROM public.ledger_transactions WHERE id = journal.reversal_of;
        END IF;
    END IF;
    IF target_id IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO payout FROM public.payouts WHERE id = target_id;
    IF NOT FOUND OR payout.request_hash IS NULL THEN RETURN NULL; END IF;

    IF payout.status IN ('processing', 'paid', 'failed') AND payout.processing_started_at IS NULL THEN
        RAISE EXCEPTION 'Payout must be claimed before processing or confirmation' USING ERRCODE = '23514';
    END IF;
    IF payout.status IN ('requested', 'canceled') AND payout.processing_started_at IS NOT NULL THEN
        RAISE EXCEPTION 'Unsent payout cannot have processing history' USING ERRCODE = '23514';
    END IF;
    IF payout.status = 'failed' AND (payout.partner_ref IS NULL OR payout.failure_reason IS NULL
        OR payout.failure_reason NOT IN ('rejected', 'invalid_destination', 'account_closed',
            'compliance_rejected', 'insufficient_partner_funds', 'transfer_failed')) THEN
        RAISE EXCEPTION 'Failed payout requires a definitive normalized partner result' USING ERRCODE = '23514';
    END IF;

    -- A managed payout has its one hold and, eventually, one terminal journal.
    -- In particular, a payout_paid journal may not commit while still processing.
    IF EXISTS (
        SELECT 1 FROM public.ledger_transactions t WHERE t.payout_id = payout.id
          AND t.id IS DISTINCT FROM payout.reservation_transaction_id
          AND t.id IS DISTINCT FROM payout.completion_transaction_id
    ) THEN
        RAISE EXCEPTION 'Payout journal is not linked to its reservation or completion' USING ERRCODE = '23514';
    END IF;
    IF payout.status <> 'paid' THEN RETURN NULL; END IF;

    SELECT COUNT(*),
      COUNT(*) FILTER (WHERE a.type = 'merchant_reserved' AND a.wallet_id = payout.wallet_id
        AND a.normal_balance = 'credit' AND NOT a.allow_negative AND e.direction = 'debit'
        AND e.amount_minor::numeric = payout.amount_minor::numeric + payout.fee_minor::numeric
        AND e.currency = payout.currency AND a.currency = payout.currency AND a.mode = payout.mode),
      COUNT(*) FILTER (WHERE a.type = 'partner_safeguard' AND a.acquirer_id = payout.acquirer_id
        AND a.wallet_id IS NULL AND a.normal_balance = 'debit' AND NOT a.allow_negative
        AND e.direction = 'credit' AND e.amount_minor = payout.amount_minor
        AND e.currency = payout.currency AND a.currency = payout.currency AND a.mode = payout.mode),
      COUNT(*) FILTER (WHERE a.type = 'fees_revenue' AND a.wallet_id IS NULL AND a.acquirer_id IS NULL
        AND a.code = 'platform:fees_revenue:' || payout.mode::text
        AND a.normal_balance = 'credit' AND NOT a.allow_negative
        AND e.direction = 'credit' AND e.amount_minor = payout.fee_minor
        AND e.currency = payout.currency AND a.currency = payout.currency AND a.mode = payout.mode)
      INTO entry_count, reserved_count, asset_count, fee_count
    FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = payout.completion_transaction_id;
    IF reserved_count <> 1 OR asset_count <> 1 OR
        (payout.fee_minor = 0 AND (entry_count <> 2 OR fee_count <> 0)) OR
        (payout.fee_minor > 0 AND (entry_count <> 3 OR fee_count <> 1)) THEN
        RAISE EXCEPTION 'Paid payout journal must consume its exact hold, partner principal and fee'
            USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payouts_completion_consistent
    AFTER INSERT OR UPDATE ON public.payouts DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.payouts_check_completion();
CREATE CONSTRAINT TRIGGER ledger_payout_completion_consistent
    AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.payouts_check_completion();
CREATE CONSTRAINT TRIGGER ledger_entries_payout_completion_consistent
    AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.payouts_check_completion();
