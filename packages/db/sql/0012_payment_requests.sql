-- Preserve historical rows. New requests pin routing and record versioned history.
LOCK TABLE public.wallets, public.payment_links, public.payments, public.payment_events IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.wallets ADD CONSTRAINT wallets_payment_partner_context_key
    UNIQUE (id, merchant_id, mode, currency, held_by);
ALTER TABLE public.payment_links ADD CONSTRAINT payment_links_owner_context_key
    UNIQUE (id, merchant_id, mode, currency);
ALTER TABLE public.payments
    ADD COLUMN wallet_id UUID,
    ADD COLUMN merchant_acquirer_account_id UUID,
    ADD COLUMN idempotency_key TEXT,
    ADD COLUMN request_hash TEXT,
    ADD COLUMN pending_at TIMESTAMPTZ,
    ADD CONSTRAINT payments_request_hash_format CHECK (request_hash IS NULL OR request_hash ~ '^[a-f0-9]{64}$'),
    ADD CONSTRAINT payments_wallet_partner_context_fk
        FOREIGN KEY (wallet_id, merchant_id, mode, currency, acquirer_id)
        REFERENCES public.wallets(id, merchant_id, mode, currency, held_by),
    ADD CONSTRAINT payments_partner_account_context_fk
        FOREIGN KEY (merchant_acquirer_account_id, merchant_id, acquirer_id, mode)
        REFERENCES public.merchant_acquirer_accounts(id, merchant_id, acquirer_id, mode),
    ADD CONSTRAINT payments_link_owner_context_fk
        FOREIGN KEY (payment_link_id, merchant_id, mode, currency)
        REFERENCES public.payment_links(id, merchant_id, mode, currency);
CREATE UNIQUE INDEX payments_request_idempotency_key ON public.payments(merchant_id, mode, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX payments_merchant_mode_created_idx ON public.payments(merchant_id, mode, created_at DESC, id DESC);
ALTER TABLE public.payment_events ADD COLUMN payment_version INTEGER,
    ADD CONSTRAINT payment_events_version_nonnegative CHECK (payment_version IS NULL OR payment_version >= 0),
    ADD CONSTRAINT payment_events_payment_version_key UNIQUE(payment_id, payment_version);

CREATE FUNCTION public.payments_preserve_request()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Payment records are preserved; do not delete payment history' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'INSERT' THEN
        IF NEW.request_hash IS NULL OR NEW.idempotency_key IS NULL OR NEW.wallet_id IS NULL
            OR NEW.merchant_acquirer_account_id IS NULL THEN
            RAISE EXCEPTION 'New payments require request metadata and pinned wallet/partner routing' USING ERRCODE = '23514';
        END IF;
        IF NEW.status <> 'created' OR NEW.version <> 0 OR NEW.pending_at IS NOT NULL THEN
            RAISE EXCEPTION 'New payments must start as unsubmitted created requests' USING ERRCODE = '23514';
        END IF;
        NEW.created_at := statement_timestamp();
    ELSE
        IF ROW(NEW.id, NEW.merchant_id, NEW.acquirer_id, NEW.payment_link_id, NEW.mode,
            NEW.amount_minor, NEW.currency, NEW.order_ref, NEW.wallet_id,
            NEW.merchant_acquirer_account_id, NEW.idempotency_key, NEW.request_hash, NEW.created_at)
            IS DISTINCT FROM ROW(OLD.id, OLD.merchant_id, OLD.acquirer_id, OLD.payment_link_id, OLD.mode,
            OLD.amount_minor, OLD.currency, OLD.order_ref, OLD.wallet_id,
            OLD.merchant_acquirer_account_id, OLD.idempotency_key, OLD.request_hash, OLD.created_at) THEN
            RAISE EXCEPTION 'Payment intent and partner routing are immutable' USING ERRCODE = '23514';
        END IF;
        IF OLD.request_hash IS NULL THEN RETURN NEW; END IF;
        IF NEW.version <> OLD.version THEN
            RAISE EXCEPTION 'Payment version is managed by the database' USING ERRCODE = '23514';
        END IF;
        IF NEW.status IS DISTINCT FROM OLD.status THEN
            IF OLD.status <> 'created' OR NEW.status <> 'pending' THEN
                RAISE EXCEPTION 'Payment completion requires the capture workflow' USING ERRCODE = '23514';
            END IF;
            NEW.version := OLD.version + 1;
            NEW.pending_at := statement_timestamp();
        ELSIF NEW.pending_at IS DISTINCT FROM OLD.pending_at THEN
            RAISE EXCEPTION 'Payment pending timestamp is immutable' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF NEW.amount_refunded_minor <> 0 OR NEW.succeeded_at IS NOT NULL OR NEW.acquirer_txn_id IS NOT NULL
        OR NEW.acquirer_auth_code IS NOT NULL OR NEW.failure_code IS NOT NULL OR NEW.failure_message IS NOT NULL THEN
        RAISE EXCEPTION 'Partner outcomes require the capture workflow' USING ERRCODE = '23514';
    END IF;
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END $$;
CREATE TRIGGER payments_preserve_request BEFORE INSERT OR UPDATE OR DELETE ON public.payments
    FOR EACH ROW EXECUTE FUNCTION public.payments_preserve_request();

CREATE FUNCTION public.payment_reject_history_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Payment history is append-only' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER payment_events_no_update_delete BEFORE UPDATE OR DELETE ON public.payment_events
    FOR EACH ROW EXECUTE FUNCTION public.payment_reject_history_mutation();
CREATE TRIGGER payment_events_no_truncate BEFORE TRUNCATE ON public.payment_events
    FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();
CREATE TRIGGER payments_no_truncate BEFORE TRUNCATE ON public.payments
    FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();

CREATE FUNCTION public.payments_check_history()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    target_id UUID;
    payment public.payments%ROWTYPE;
    event_count BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'payments' THEN target_id := NEW.id;
    ELSE target_id := NEW.payment_id; END IF;
    SELECT * INTO payment FROM public.payments WHERE id = target_id;
    IF NOT FOUND OR payment.request_hash IS NULL THEN RETURN NULL; END IF;
    SELECT COUNT(*) INTO event_count FROM public.payment_events WHERE payment_id = target_id;
    IF event_count <> payment.version::bigint + 1 OR NOT EXISTS (
        SELECT 1 FROM public.payment_events WHERE payment_id = target_id
          AND payment_version = 0 AND from_status IS NULL AND to_status = 'created' AND source = 'api'
    ) OR NOT EXISTS (
        SELECT 1 FROM public.payment_events WHERE payment_id = target_id
          AND payment_version = payment.version AND to_status = payment.status
    ) OR EXISTS (
        SELECT 1 FROM public.payment_events WHERE payment_id = target_id
          AND (payment_version IS NULL OR payment_version > payment.version OR source <> 'api'
            OR (payment_version = 1 AND (from_status IS DISTINCT FROM 'created'::public.payment_status OR to_status <> 'pending')))
    ) THEN
        RAISE EXCEPTION 'Payment status requires exact versioned append-only history' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payments_history_consistent AFTER INSERT OR UPDATE ON public.payments
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payments_check_history();
CREATE CONSTRAINT TRIGGER payment_events_history_consistent AFTER INSERT ON public.payment_events
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payments_check_history();
