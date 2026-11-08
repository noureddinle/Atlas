-- Enum additions are not referenced by a DDL default/check/index until commit.
-- New requests explicitly supply 'requested'; historical defaults remain intact.
ALTER TYPE public.refund_status ADD VALUE IF NOT EXISTS 'requested';
ALTER TYPE public.refund_status ADD VALUE IF NOT EXISTS 'processing';
ALTER TYPE public.refund_status ADD VALUE IF NOT EXISTS 'canceled';
LOCK TABLE public.payments, public.refunds, public.ledger_transactions, public.ledger_entries IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.payments ADD CONSTRAINT payments_refund_context_key
    UNIQUE(id, merchant_id, mode, currency, acquirer_id, wallet_id, merchant_acquirer_account_id);
ALTER TABLE public.ledger_transactions ADD CONSTRAINT ledger_transactions_refund_context_key
    UNIQUE(id, merchant_id, mode, payment_id, refund_id);
ALTER TABLE public.refunds
    ADD COLUMN merchant_id UUID,
    ADD COLUMN mode public.env_mode,
    ADD COLUMN currency CHAR(3),
    ADD COLUMN acquirer_id SMALLINT,
    ADD COLUMN wallet_id UUID,
    ADD COLUMN merchant_acquirer_account_id UUID,
    ADD COLUMN idempotency_key TEXT,
    ADD COLUMN request_hash TEXT,
    ADD COLUMN reservation_transaction_id UUID UNIQUE,
    ADD COLUMN completion_transaction_id UUID UNIQUE,
    ADD CONSTRAINT refunds_request_hash_format CHECK(request_hash IS NULL OR request_hash ~ '^[a-f0-9]{64}$'),
    ADD CONSTRAINT refunds_payment_context_fk FOREIGN KEY(payment_id, merchant_id, mode, currency, acquirer_id, wallet_id, merchant_acquirer_account_id)
      REFERENCES public.payments(id, merchant_id, mode, currency, acquirer_id, wallet_id, merchant_acquirer_account_id),
    ADD CONSTRAINT refunds_reservation_context_fk FOREIGN KEY(reservation_transaction_id, merchant_id, mode, payment_id, id)
      REFERENCES public.ledger_transactions(id, merchant_id, mode, payment_id, refund_id) DEFERRABLE INITIALLY DEFERRED,
    ADD CONSTRAINT refunds_completion_context_fk FOREIGN KEY(completion_transaction_id, merchant_id, mode, payment_id, id)
      REFERENCES public.ledger_transactions(id, merchant_id, mode, payment_id, refund_id) DEFERRABLE INITIALLY DEFERRED;
CREATE UNIQUE INDEX refunds_request_key ON public.refunds(merchant_id, mode, idempotency_key) WHERE request_hash IS NOT NULL;
CREATE INDEX refunds_payment_idx ON public.refunds(payment_id);
CREATE INDEX refunds_merchant_mode_created_idx ON public.refunds(merchant_id, mode, created_at DESC, id DESC);

CREATE FUNCTION public.refunds_preserve_request()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Refund history is preserved; do not delete refund records' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'INSERT' THEN
      IF NEW.request_hash IS NULL OR NEW.idempotency_key IS NULL OR NEW.merchant_id IS NULL OR NEW.mode IS NULL
        OR NEW.currency IS NULL OR NEW.acquirer_id IS NULL OR NEW.wallet_id IS NULL OR NEW.merchant_acquirer_account_id IS NULL
        OR NEW.status::text <> 'requested' OR NEW.acquirer_ref IS NOT NULL
        OR NEW.reason IS NULL OR NEW.reason NOT IN ('requested_by_customer', 'duplicate', 'fraudulent') THEN
        RAISE EXCEPTION 'New refunds require normalized unsent intent and pinned payment routing' USING ERRCODE = '23514';
      END IF;
      NEW.created_at := clock_timestamp();
    ELSE
      IF ROW(NEW.id, NEW.payment_id, NEW.merchant_id, NEW.mode, NEW.currency, NEW.acquirer_id, NEW.wallet_id,
        NEW.merchant_acquirer_account_id, NEW.amount_minor, NEW.reason, NEW.idempotency_key, NEW.request_hash, NEW.created_at)
        IS DISTINCT FROM ROW(OLD.id, OLD.payment_id, OLD.merchant_id, OLD.mode, OLD.currency, OLD.acquirer_id, OLD.wallet_id,
        OLD.merchant_acquirer_account_id, OLD.amount_minor, OLD.reason, OLD.idempotency_key, OLD.request_hash, OLD.created_at) THEN
        RAISE EXCEPTION 'Refund intent and routing are immutable' USING ERRCODE = '23514';
      END IF;
      IF OLD.request_hash IS NULL THEN RETURN NEW; END IF;
      IF NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status::text = 'requested' AND NEW.status::text = 'canceled') THEN
        RAISE EXCEPTION 'Refund submission and outcomes require the confirmation workflow' USING ERRCODE = '23514';
      END IF;
      IF (OLD.reservation_transaction_id IS NOT NULL AND NEW.reservation_transaction_id IS DISTINCT FROM OLD.reservation_transaction_id)
        OR (OLD.completion_transaction_id IS NOT NULL AND NEW.completion_transaction_id IS DISTINCT FROM OLD.completion_transaction_id)
        OR NEW.acquirer_ref IS DISTINCT FROM OLD.acquirer_ref THEN
        RAISE EXCEPTION 'Refund journal references and partner result are immutable' USING ERRCODE = '23514';
      END IF;
    END IF;
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
END $$;
CREATE TRIGGER refunds_preserve_request BEFORE INSERT OR UPDATE OR DELETE ON public.refunds
    FOR EACH ROW EXECUTE FUNCTION public.refunds_preserve_request();
CREATE TRIGGER refunds_no_truncate BEFORE TRUNCATE ON public.refunds
    FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();

CREATE FUNCTION public.refunds_check_reservation()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    payment_key UUID;
    refund public.refunds%ROWTYPE;
    payment public.payments%ROWTYPE;
    journal public.ledger_transactions%ROWTYPE;
    committed_amount NUMERIC;
    n BIGINT;
    available_count BIGINT;
    reserved_count BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'refunds' THEN payment_key := NEW.payment_id;
    ELSIF TG_TABLE_NAME = 'payments' THEN payment_key := NEW.id;
    ELSE
      IF TG_TABLE_NAME = 'ledger_entries' THEN
        SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
      ELSE journal := NEW; END IF;
      IF journal.refund_id IS NOT NULL THEN
        SELECT payment_id INTO payment_key FROM public.refunds WHERE id = journal.refund_id;
      ELSIF journal.reversal_of IS NOT NULL THEN
        SELECT r.payment_id INTO payment_key FROM public.ledger_transactions original
          JOIN public.refunds r ON r.id = original.refund_id WHERE original.id = journal.reversal_of;
      END IF;
    END IF;
    IF payment_key IS NULL THEN RETURN NULL; END IF;
    -- The parent lock serializes budget checks even for direct SQL writers.
    SELECT * INTO payment FROM public.payments WHERE id = payment_key FOR NO KEY UPDATE;
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.refunds WHERE payment_id = payment_key AND request_hash IS NOT NULL) THEN RETURN NULL; END IF;
    IF EXISTS (SELECT 1 FROM public.refunds WHERE payment_id = payment_key AND request_hash IS NULL) THEN
      RAISE EXCEPTION 'Historical refunds require reconciliation before managed refund requests' USING ERRCODE = '23514';
    END IF;
    SELECT COALESCE(SUM(amount_minor), 0) INTO committed_amount FROM public.refunds
      WHERE payment_id = payment_key AND status::text IN ('requested', 'processing', 'pending', 'succeeded');
    IF committed_amount > payment.amount_minor::numeric THEN
      RAISE EXCEPTION 'Refund requests exceed the original payment principal' USING ERRCODE = '23514';
    END IF;
    FOR refund IN SELECT * FROM public.refunds WHERE payment_id = payment_key AND request_hash IS NOT NULL LOOP
      IF payment.status::text <> 'succeeded' OR payment.capture_transaction_id IS NULL OR payment.amount_refunded_minor <> 0
        OR NOT EXISTS (SELECT 1 FROM public.settlement_lines l JOIN public.settlements s ON s.id = l.settlement_id
          WHERE l.payment_id = payment.id AND l.posting_transaction_id IS NOT NULL AND s.request_hash IS NOT NULL
            AND s.merchant_id = refund.merchant_id AND s.acquirer_id = refund.acquirer_id
            AND s.mode = refund.mode AND s.currency = refund.currency AND s.wallet_id = refund.wallet_id) THEN
        RAISE EXCEPTION 'Refund request requires a fully settled captured payment' USING ERRCODE = '23514';
      END IF;
      IF refund.reservation_transaction_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.ledger_transactions WHERE id = refund.reservation_transaction_id AND refund_id = refund.id
          AND payment_id = refund.payment_id AND merchant_id = refund.merchant_id AND mode = refund.mode AND type = 'hold' AND reversal_of IS NULL
      ) THEN
        RAISE EXCEPTION 'Refund requires its own reservation journal' USING ERRCODE = '23514';
      END IF;
      SELECT COUNT(*),
        COUNT(*) FILTER(WHERE a.type = 'merchant_available' AND e.direction = 'debit'
          AND a.wallet_id = refund.wallet_id AND a.mode = refund.mode AND a.currency = refund.currency AND e.currency = refund.currency
          AND a.normal_balance = 'credit' AND NOT a.allow_negative AND e.amount_minor = refund.amount_minor),
        COUNT(*) FILTER(WHERE a.type = 'merchant_reserved' AND e.direction = 'credit'
          AND a.wallet_id = refund.wallet_id AND a.mode = refund.mode AND a.currency = refund.currency AND e.currency = refund.currency
          AND a.normal_balance = 'credit' AND NOT a.allow_negative AND e.amount_minor = refund.amount_minor)
        INTO n, available_count, reserved_count FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id = e.account_id
        WHERE e.transaction_id = refund.reservation_transaction_id;
      IF n <> 2 OR available_count <> 1 OR reserved_count <> 1 THEN
        RAISE EXCEPTION 'Refund hold must move its exact principal from available to reserved' USING ERRCODE = '23514';
      END IF;
      IF EXISTS (SELECT 1 FROM public.ledger_transactions WHERE refund_id = refund.id
        AND id IS DISTINCT FROM refund.reservation_transaction_id AND id IS DISTINCT FROM refund.completion_transaction_id) THEN
        RAISE EXCEPTION 'Refund journal is not linked to its reservation or completion' USING ERRCODE = '23514';
      END IF;
      IF refund.status::text = 'requested' THEN
        IF refund.completion_transaction_id IS NOT NULL OR EXISTS (SELECT 1 FROM public.ledger_transactions WHERE reversal_of = refund.reservation_transaction_id) THEN
          RAISE EXCEPTION 'Unsent refund reservation cannot be released independently' USING ERRCODE = '23514';
        END IF;
      ELSIF refund.status::text = 'canceled' THEN
        IF refund.completion_transaction_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.ledger_transactions
          WHERE id = refund.completion_transaction_id AND refund_id = refund.id AND payment_id = refund.payment_id
            AND reversal_of = refund.reservation_transaction_id) THEN
          RAISE EXCEPTION 'Canceled refund requires an exact reservation reversal' USING ERRCODE = '23514';
        END IF;
      ELSE
        RAISE EXCEPTION 'Refund outcomes require the confirmation workflow' USING ERRCODE = '23514';
      END IF;
      IF refund.completion_transaction_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.ledger_transactions WHERE reversal_of = refund.completion_transaction_id) THEN
        RAISE EXCEPTION 'Refund completion cannot be reversed independently' USING ERRCODE = '23514';
      END IF;
    END LOOP;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER refunds_reservation_consistent AFTER INSERT OR UPDATE ON public.refunds
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.refunds_check_reservation();
CREATE CONSTRAINT TRIGGER payments_refund_reservation_consistent AFTER UPDATE ON public.payments
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.refunds_check_reservation();
CREATE CONSTRAINT TRIGGER ledger_refund_reservation_consistent AFTER INSERT ON public.ledger_transactions
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.refunds_check_reservation();
CREATE CONSTRAINT TRIGGER ledger_entries_refund_reservation_consistent AFTER INSERT ON public.ledger_entries
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.refunds_check_reservation();
