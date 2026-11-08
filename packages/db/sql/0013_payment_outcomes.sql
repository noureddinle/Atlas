-- Historical assets and payment rows are preserved, without invented outcomes.
LOCK TABLE public.wallets, public.ledger_accounts, public.payments, public.payment_events,
    public.ledger_transactions, public.ledger_entries IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.ledger_accounts DROP CONSTRAINT ledger_accounts_partner_scope,
    ADD CONSTRAINT ledger_accounts_partner_scope CHECK (
      acquirer_id IS NULL OR (type IN ('partner_safeguard', 'acquirer_receivable')
        AND wallet_id IS NULL AND normal_balance = 'debit' AND NOT allow_negative
        AND code = 'partner:' || acquirer_id::text || ':' ||
          CASE WHEN type = 'partner_safeguard' THEN 'safeguard' ELSE 'receivable' END
          || ':' || mode::text || ':' || currency::text)
    );
ALTER TABLE public.ledger_transactions ADD CONSTRAINT ledger_transactions_payment_context_key
    UNIQUE(id, merchant_id, mode, payment_id);
ALTER TABLE public.payments
    ADD COLUMN capture_transaction_id UUID UNIQUE,
    ADD COLUMN confirmed_at TIMESTAMPTZ,
    ADD COLUMN outcome_source TEXT,
    ADD CONSTRAINT payments_outcome_source CHECK (outcome_source IS NULL OR outcome_source IN ('acquirer_callback', 'reconciliation')),
    ADD CONSTRAINT payments_capture_context_fk FOREIGN KEY(capture_transaction_id, merchant_id, mode, id)
      REFERENCES public.ledger_transactions(id, merchant_id, mode, payment_id) DEFERRABLE INITIALLY DEFERRED;
CREATE UNIQUE INDEX payments_partner_transaction_key ON public.payments(acquirer_id, mode, acquirer_txn_id)
    WHERE request_hash IS NOT NULL AND acquirer_txn_id IS NOT NULL;
CREATE INDEX payments_wallet_confirmed_idx ON public.payments(wallet_id, confirmed_at)
    WHERE succeeded_at IS NOT NULL;

-- Application accounting policy: gross incoming volume is assigned to the UTC
-- calendar month in which the confirmation is recorded, not a provider-supplied date.
-- Pending admissions retain capacity until an authenticated definitive outcome.
CREATE FUNCTION public.payment_capacity_error(
    wallet_key UUID, excluded_payment UUID, incoming BIGINT, include_admissions BOOLEAN
) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
    wallet public.wallets%ROWTYPE;
    limits public.wallet_tier_limits%ROWTYPE;
    n BIGINT;
    valid BIGINT;
    balances NUMERIC;
    admissions NUMERIC;
    monthly NUMERIC;
    month_start TIMESTAMPTZ;
BEGIN
    SELECT * INTO wallet FROM public.wallets WHERE id = wallet_key FOR UPDATE;
    IF NOT FOUND THEN RETURN 'account_configuration'; END IF;
    SELECT * INTO limits FROM public.wallet_tier_limits WHERE tier = wallet.tier FOR SHARE;
    IF NOT FOUND OR limits.max_balance_minor <= 0 OR limits.max_monthly_in_minor <= 0
        OR limits.max_single_txn_minor <= 0 THEN RETURN 'limits_invalid'; END IF;
    SELECT COUNT(*), COUNT(*) FILTER (WHERE b.account_id IS NOT NULL AND b.balance_minor >= 0
        AND a.mode = wallet.mode AND a.currency = wallet.currency
        AND a.normal_balance = 'credit' AND NOT a.allow_negative), COALESCE(SUM(b.balance_minor), 0)
      INTO n, valid, balances
      FROM public.ledger_accounts a LEFT JOIN public.account_balances b ON b.account_id = a.id
      WHERE a.wallet_id = wallet.id AND a.type IN ('merchant_pending', 'merchant_available', 'merchant_reserved');
    IF n <> 3 OR valid <> 3 THEN RETURN 'account_configuration'; END IF;
    admissions := 0;
    IF include_admissions THEN
      SELECT COALESCE(SUM(amount_minor), 0) INTO admissions FROM public.payments
        WHERE wallet_id = wallet.id AND mode = wallet.mode AND currency = wallet.currency
          AND status = 'pending' AND id IS DISTINCT FROM excluded_payment;
    END IF;
    month_start := date_trunc('month', statement_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
    SELECT COALESCE(SUM(amount_minor), 0) INTO monthly FROM public.payments
      WHERE wallet_id = wallet.id AND mode = wallet.mode AND currency = wallet.currency
        AND succeeded_at IS NOT NULL AND confirmed_at >= month_start
        AND confirmed_at < ((month_start AT TIME ZONE 'UTC' + INTERVAL '1 month') AT TIME ZONE 'UTC');
    IF incoming > limits.max_single_txn_minor THEN RETURN 'single_transaction_limit'; END IF;
    IF balances + admissions + incoming > limits.max_balance_minor THEN RETURN 'wallet_balance_limit'; END IF;
    IF monthly + admissions + incoming > limits.max_monthly_in_minor THEN RETURN 'monthly_incoming_limit'; END IF;
    RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.ledger_require_safeguard_partner()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.type IN ('partner_safeguard', 'acquirer_receivable') AND NEW.acquirer_id IS NULL THEN
        RAISE EXCEPTION 'New partner asset accounts require an explicit partner'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.ledger_check_partner_context()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    journal public.ledger_transactions%ROWTYPE;
    partner SMALLINT;
    partner_count BIGINT;
BEGIN
    SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
    IF EXISTS (
        SELECT 1 FROM public.ledger_entries e
        JOIN public.ledger_accounts a ON a.id = e.account_id
        WHERE e.transaction_id = journal.id AND a.type IN ('partner_safeguard', 'acquirer_receivable') AND a.acquirer_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Pooled partner asset accounts are historical; new postings require partner accounts'
            USING ERRCODE = '23514';
    END IF;
    SELECT MIN(a.acquirer_id), COUNT(DISTINCT a.acquirer_id) INTO partner, partner_count
    FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = journal.id AND a.acquirer_id IS NOT NULL;
    IF partner_count = 0 THEN RETURN NULL; END IF;
    IF partner_count <> 1 OR journal.merchant_id IS NULL THEN
        RAISE EXCEPTION 'Safeguarding journal requires one partner and an owning merchant'
            USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.ledger_entries e
        JOIN public.ledger_accounts a ON a.id = e.account_id
        JOIN public.wallets w ON w.id = a.wallet_id
        WHERE e.transaction_id = journal.id AND w.held_by IS DISTINCT FROM partner
    ) THEN
        RAISE EXCEPTION 'Safeguarding partner does not match the journal wallet'
            USING ERRCODE = '23514';
    END IF;
    IF (journal.payment_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.payments WHERE id = journal.payment_id AND acquirer_id IS DISTINCT FROM partner
    )) OR (journal.payout_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.payouts WHERE id = journal.payout_id AND acquirer_id IS DISTINCT FROM partner
    )) OR (journal.refund_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.refunds r JOIN public.payments p ON p.id = r.payment_id
        WHERE r.id = journal.refund_id AND p.acquirer_id IS DISTINCT FROM partner
    )) THEN
        RAISE EXCEPTION 'Safeguarding partner does not match the journal business reference'
            USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.payments_preserve_request()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    capacity_error TEXT;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Payment records are preserved; do not delete payment history' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'INSERT' THEN
        IF NEW.request_hash IS NULL OR NEW.idempotency_key IS NULL OR NEW.wallet_id IS NULL
            OR NEW.merchant_acquirer_account_id IS NULL THEN
            RAISE EXCEPTION 'New payments require request metadata and pinned wallet/partner routing' USING ERRCODE = '23514';
        END IF;
        IF NEW.status <> 'created' OR NEW.version <> 0 OR NEW.pending_at IS NOT NULL
            OR NEW.capture_transaction_id IS NOT NULL OR NEW.confirmed_at IS NOT NULL OR NEW.outcome_source IS NOT NULL THEN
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
        IF OLD.status IN ('succeeded', 'failed', 'canceled') AND ROW(
            NEW.status, NEW.acquirer_txn_id, NEW.succeeded_at, NEW.failure_code, NEW.amount_refunded_minor,
            NEW.capture_transaction_id, NEW.confirmed_at, NEW.outcome_source
        ) IS DISTINCT FROM ROW(OLD.status, OLD.acquirer_txn_id, OLD.succeeded_at, OLD.failure_code,
            OLD.amount_refunded_minor, OLD.capture_transaction_id, OLD.confirmed_at, OLD.outcome_source) THEN
            RAISE EXCEPTION 'Payment terminal outcome is immutable' USING ERRCODE = '23514';
        END IF;
        IF NEW.pending_at IS DISTINCT FROM OLD.pending_at THEN
            RAISE EXCEPTION 'Payment pending timestamp is immutable' USING ERRCODE = '23514';
        END IF;
        IF NEW.status IS DISTINCT FROM OLD.status THEN
            IF OLD.status = 'created' AND NEW.status = 'pending' THEN
                capacity_error := public.payment_capacity_error(NEW.wallet_id, NEW.id, NEW.amount_minor, TRUE);
                IF capacity_error IS NOT NULL THEN
                    RAISE EXCEPTION 'Payment admission capacity check failed'
                      USING ERRCODE = '23514', CONSTRAINT = 'payments_' || capacity_error;
                END IF;
                IF NOT EXISTS (SELECT 1 FROM public.ledger_accounts a JOIN public.account_balances b ON b.account_id = a.id
                    WHERE a.acquirer_id = NEW.acquirer_id AND a.mode = NEW.mode AND a.currency = NEW.currency
                      AND a.type = 'acquirer_receivable' AND b.balance_minor >= 0) THEN
                    RAISE EXCEPTION 'Partner receivable account is not ready' USING ERRCODE = '23514', CONSTRAINT = 'payments_receivable_not_ready';
                END IF;
                NEW.pending_at := statement_timestamp();
            ELSIF OLD.status = 'pending' AND NEW.status IN ('succeeded', 'failed', 'canceled') THEN
                IF OLD.pending_at IS NULL OR NEW.outcome_source IS NULL THEN
                    RAISE EXCEPTION 'Partner outcome requires a claimed payment and normalized source' USING ERRCODE = '23514';
                END IF;
                NEW.confirmed_at := statement_timestamp();
            ELSE
                RAISE EXCEPTION 'Invalid payment outcome transition' USING ERRCODE = '23514';
            END IF;
            NEW.version := OLD.version + 1;
        ELSIF NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at OR NEW.outcome_source IS DISTINCT FROM OLD.outcome_source THEN
            RAISE EXCEPTION 'Payment confirmation metadata is immutable' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF NEW.amount_refunded_minor <> 0 OR NEW.acquirer_auth_code IS NOT NULL OR NEW.failure_message IS NOT NULL THEN
        RAISE EXCEPTION 'Refunds and raw provider fields are not part of payment capture' USING ERRCODE = '23514';
    END IF;
    IF NEW.acquirer_txn_id IS NOT NULL AND NEW.acquirer_txn_id !~ '^[!-~]{1,255}$' THEN
        RAISE EXCEPTION 'Invalid normalized partner transaction reference' USING ERRCODE = '23514';
    END IF;
    IF NEW.status IN ('created', 'pending') AND (NEW.acquirer_txn_id IS NOT NULL OR NEW.succeeded_at IS NOT NULL
        OR NEW.failure_code IS NOT NULL OR NEW.capture_transaction_id IS NOT NULL OR NEW.confirmed_at IS NOT NULL OR NEW.outcome_source IS NOT NULL) THEN
        RAISE EXCEPTION 'Unconfirmed payment cannot contain terminal outcome metadata' USING ERRCODE = '23514';
    ELSIF NEW.status = 'succeeded' AND (NEW.acquirer_txn_id IS NULL OR NEW.succeeded_at IS NULL OR NOT isfinite(NEW.succeeded_at)
        OR NEW.failure_code IS NOT NULL OR NEW.capture_transaction_id IS NULL) THEN
        RAISE EXCEPTION 'Successful payment requires a normalized receipt and its capture journal' USING ERRCODE = '23514';
    ELSIF NEW.status IN ('failed', 'canceled') THEN
        IF NEW.succeeded_at IS NOT NULL OR NEW.capture_transaction_id IS NOT NULL OR NEW.failure_code IS NULL OR
          (NEW.status = 'failed' AND NEW.failure_code NOT IN ('declined', 'insufficient_funds', 'authentication_failed', 'expired', 'provider_rejected')) OR
          (NEW.status = 'canceled' AND NEW.failure_code NOT IN ('customer_canceled', 'provider_canceled')) THEN
            RAISE EXCEPTION 'Non-captured payment requires a definitive normalized outcome' USING ERRCODE = '23514';
        END IF;
    END IF;
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.payments_check_history()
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
          AND (payment_version IS NULL OR payment_version > payment.version
            OR (payment_version IN (0, 1) AND source <> 'api')
            OR (payment_version = 1 AND (from_status IS DISTINCT FROM 'created'::public.payment_status OR to_status <> 'pending'))
            OR (payment_version = 2 AND (from_status IS DISTINCT FROM 'pending'::public.payment_status
                OR to_status NOT IN ('succeeded', 'failed', 'canceled') OR source IS DISTINCT FROM payment.outcome_source)))
    ) THEN
        RAISE EXCEPTION 'Payment status requires exact versioned append-only history' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;

CREATE FUNCTION public.review_payment_capture(payment_key UUID)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    payment public.payments%ROWTYPE;
    review_reason TEXT;
    wallet_key UUID;
BEGIN
    SELECT * INTO payment FROM public.payments WHERE id = payment_key;
    IF NOT FOUND OR payment.request_hash IS NULL OR payment.status <> 'succeeded' THEN RETURN; END IF;
    -- Record confirmed funds even after a limit/tier change; pending funds stay
    -- non-withdrawable and an active wallet freezes for review. Never erase money.
    review_reason := public.payment_capacity_error(payment.wallet_id, NULL, 0, FALSE);
    IF review_reason IS NULL AND EXISTS (SELECT 1 FROM public.wallets w
      JOIN public.wallet_tier_limits l ON l.tier = w.tier
      WHERE w.id = payment.wallet_id AND payment.amount_minor > l.max_single_txn_minor) THEN
        review_reason := 'single_transaction_limit';
    END IF;
    IF review_reason IS NOT NULL THEN
      UPDATE public.wallets SET status = 'frozen', frozen_reason = 'payment_limit_review', updated_at = statement_timestamp()
        WHERE id = payment.wallet_id AND status = 'active' RETURNING id INTO wallet_key;
      IF FOUND THEN
        INSERT INTO public.audit_logs(merchant_id, actor, action, target, data)
          VALUES(payment.merchant_id, 'system:api', 'wallet.limit_review_required', 'wallet:' || wallet_key::text,
            jsonb_build_object('mode', payment.mode::text));
      END IF;
    END IF;
END $$;

CREATE FUNCTION public.payments_check_capture()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    target_id UUID;
    journal public.ledger_transactions%ROWTYPE;
    payment public.payments%ROWTYPE;
    entry_count BIGINT;
    pending_count BIGINT;
    receivable_count BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'payments' THEN target_id := NEW.id;
    ELSE
      IF TG_TABLE_NAME = 'ledger_entries' THEN
        SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
      ELSE journal := NEW; END IF;
      target_id := journal.payment_id;
      IF target_id IS NULL AND journal.reversal_of IS NOT NULL THEN
        SELECT payment_id INTO target_id FROM public.ledger_transactions WHERE id = journal.reversal_of;
      END IF;
    END IF;
    IF target_id IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO payment FROM public.payments WHERE id = target_id;
    IF NOT FOUND OR payment.request_hash IS NULL THEN RETURN NULL; END IF;
    IF EXISTS (SELECT 1 FROM public.ledger_transactions WHERE payment_id = payment.id AND type = 'payment_captured'
        AND id IS DISTINCT FROM payment.capture_transaction_id) THEN
      RAISE EXCEPTION 'Payment capture journal is not linked to its confirmed payment' USING ERRCODE = '23514';
    END IF;
    IF payment.status <> 'succeeded' THEN RETURN NULL; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.ledger_transactions WHERE id = payment.capture_transaction_id
        AND payment_id = payment.id AND merchant_id = payment.merchant_id AND mode = payment.mode
        AND type = 'payment_captured' AND reversal_of IS NULL)
      OR EXISTS (SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payment.capture_transaction_id) THEN
      RAISE EXCEPTION 'Successful payment requires its immutable capture journal' USING ERRCODE = '23514';
    END IF;
    SELECT COUNT(*),
      COUNT(*) FILTER (WHERE a.wallet_id = payment.wallet_id AND a.type = 'merchant_pending'
        AND a.normal_balance = 'credit' AND NOT a.allow_negative AND e.direction = 'credit'
        AND e.amount_minor = payment.amount_minor AND e.currency = payment.currency AND a.currency = payment.currency AND a.mode = payment.mode),
      COUNT(*) FILTER (WHERE a.wallet_id IS NULL AND a.type = 'acquirer_receivable' AND a.acquirer_id = payment.acquirer_id
        AND a.normal_balance = 'debit' AND NOT a.allow_negative AND e.direction = 'debit'
        AND e.amount_minor = payment.amount_minor AND e.currency = payment.currency AND a.currency = payment.currency AND a.mode = payment.mode)
      INTO entry_count, pending_count, receivable_count
      FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id = e.account_id
      WHERE e.transaction_id = payment.capture_transaction_id;
    IF entry_count <> 2 OR pending_count <> 1 OR receivable_count <> 1 THEN
      RAISE EXCEPTION 'Capture must debit the exact partner receivable and credit the exact pending wallet amount' USING ERRCODE = '23514';
    END IF;
    PERFORM public.review_payment_capture(payment.id);
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payments_capture_consistent AFTER INSERT OR UPDATE ON public.payments
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payments_check_capture();
CREATE CONSTRAINT TRIGGER ledger_payment_capture_consistent AFTER INSERT ON public.ledger_transactions
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payments_check_capture();
CREATE CONSTRAINT TRIGGER ledger_entries_payment_capture_consistent AFTER INSERT ON public.ledger_entries
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payments_check_capture();
