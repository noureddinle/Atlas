-- Refuse rollback once new immutable source tags would be unreadable to old code.
LOCK TABLE public."account_balances",
    public."payment_provider_callbacks",
    public."payment_providers",
    public."api_keys",
    public."audit_logs",
    public."auth_sessions",
    public."auth_tokens",
    public."bank_account_verifications",
    public."bank_accounts",
    public."checkout_line_items",
    public."checkout_sessions",
    public."events",
    public."idempotency_keys",
    public."ledger_accounts",
    public."ledger_entries",
    public."ledger_transactions",
    public."merchant_payment_provider_accounts",
    public."merchant_members",
    public."merchant_verifications",
    public."merchants",
    public."monitoring_alerts",
    public."onboarding_decisions",
    public."payment_events",
    public."payment_links",
    public."payments",
    public."payouts",
    public."reconciliation_runs",
    public."refunds",
    public."settlement_lines",
    public."settlements",
    public."users",
    public."wallet_tier_limits",
    public."wallets",
    public."webhook_deliveries",
    public."webhook_endpoints"
    IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
    IF EXISTS (SELECT 1 FROM public.payments WHERE outcome_source = 'payment_provider_callback')
       OR EXISTS (SELECT 1 FROM public.settlements WHERE confirmation_source = 'provider_report') THEN
        RAISE EXCEPTION 'Cannot roll back provider naming while new source tags exist'
            USING ERRCODE = '55000';
    END IF;
END;
$guard$;
ALTER TABLE public.payments DROP CONSTRAINT payments_outcome_source,
    ADD CONSTRAINT payments_outcome_source CHECK (outcome_source IS NULL OR outcome_source IN ('acquirer_callback', 'reconciliation'));

ALTER FUNCTION public.wallet_preserve_payment_provider() RENAME TO wallet_preserve_partner;
ALTER FUNCTION public.ledger_require_safeguard_payment_provider() RENAME TO ledger_require_safeguard_partner;
ALTER FUNCTION public.ledger_check_payment_provider_context() RENAME TO ledger_check_partner_context;
ALTER TRIGGER "wallets_preserve_payment_provider" ON public."wallets" RENAME TO "wallets_preserve_partner";
ALTER TRIGGER "ledger_entries_payment_provider_context" ON public."ledger_entries" RENAME TO "ledger_entries_partner_context";
ALTER TRIGGER "ledger_accounts_require_safeguard_payment_provider" ON public."ledger_accounts" RENAME TO "ledger_accounts_require_safeguard_partner";
ALTER INDEX public."reconciliation_runs_payment_provider_scope_idx" RENAME TO "reconciliation_runs_partner_scope_idx";
ALTER INDEX public."payouts_payment_provider_transfer_ref_key" RENAME TO "payouts_partner_transfer_ref_key";
ALTER INDEX public."payments_payment_provider_transaction_key" RENAME TO "payments_partner_transaction_key";
ALTER INDEX public."payment_provider_callbacks_pending_idx" RENAME TO "acquirer_callbacks_pending_idx";
ALTER TABLE public."wallets" RENAME CONSTRAINT "wallets_payment_payment_provider_context_key" TO "wallets_payment_partner_context_key";
ALTER TABLE public."wallets" RENAME CONSTRAINT "wallets_payment_provider_id_fkey" TO "wallets_held_by_fkey";
ALTER TABLE public."settlements" RENAME CONSTRAINT "settlements_wallet_payment_provider_context_fk" TO "settlements_wallet_partner_context_fk";
ALTER TABLE public."settlements" RENAME CONSTRAINT "settlements_payment_provider_account_context_fk" TO "settlements_partner_account_context_fk";
ALTER TABLE public."settlements" RENAME CONSTRAINT "settlements_payment_provider_id_fkey" TO "settlements_acquirer_id_fkey";
ALTER TABLE public."reconciliation_runs" RENAME CONSTRAINT "reconciliation_runs_payment_provider_id_fkey" TO "reconciliation_runs_partner_id_fkey";
ALTER TABLE public."payouts" RENAME CONSTRAINT "payouts_payment_provider_account_context_fk" TO "payouts_partner_account_context_fk";
ALTER TABLE public."payouts" RENAME CONSTRAINT "payouts_payment_provider_id_fkey" TO "payouts_acquirer_id_fkey";
ALTER TABLE public."payments" RENAME CONSTRAINT "payments_wallet_payment_provider_context_fk" TO "payments_wallet_partner_context_fk";
ALTER TABLE public."payments" RENAME CONSTRAINT "payments_payment_provider_account_context_fk" TO "payments_partner_account_context_fk";
ALTER TABLE public."payments" RENAME CONSTRAINT "payments_payment_provider_id_order_ref_key" TO "payments_acquirer_id_order_ref_key";
ALTER TABLE public."payments" RENAME CONSTRAINT "payments_payment_provider_id_fkey" TO "payments_acquirer_id_fkey";
ALTER TABLE public."merchant_verifications" RENAME CONSTRAINT "merchant_verifications_payment_provider_id_fkey" TO "merchant_verifications_acquirer_id_fkey";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME CONSTRAINT "merchant_payment_provider_accounts_pkey" TO "merchant_acquirer_accounts_pkey";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME CONSTRAINT "merchant_payment_provider_accounts_payout_context_key" TO "merchant_acquirer_accounts_payout_context_key";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME CONSTRAINT "merchant_payment_provider_accounts_merchant_id_fkey" TO "merchant_acquirer_accounts_merchant_id_fkey";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME CONSTRAINT "merchant_payment_provider_accounts_scope_key" TO "merchant_acquirer_accounts_merchant_id_acquirer_id_mode_key";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME CONSTRAINT "merchant_payment_provider_accounts_payment_provider_id_fkey" TO "merchant_acquirer_accounts_acquirer_id_fkey";
ALTER TABLE public."ledger_entries" RENAME CONSTRAINT "ledger_entries_payment_provider_context" TO "ledger_entries_partner_context";
ALTER TABLE public."ledger_accounts" RENAME CONSTRAINT "ledger_accounts_payment_provider_scope" TO "ledger_accounts_partner_scope";
ALTER TABLE public."ledger_accounts" RENAME CONSTRAINT "ledger_accounts_payment_provider_context_key" TO "ledger_accounts_partner_context_key";
ALTER TABLE public."ledger_accounts" RENAME CONSTRAINT "ledger_accounts_payment_provider_id_fkey" TO "ledger_accounts_acquirer_id_fkey";
ALTER TABLE public."bank_account_verifications" RENAME CONSTRAINT "bank_verifications_dispatch_payment_provider_fk" TO "bank_verifications_dispatch_partner_fk";
ALTER TABLE public."bank_account_verifications" RENAME CONSTRAINT "bank_account_verifications_payment_provider_id_fkey" TO "bank_account_verifications_acquirer_id_fkey";
ALTER TABLE public."payment_providers" RENAME CONSTRAINT "payment_providers_pkey" TO "acquirers_pkey";
ALTER TABLE public."payment_providers" RENAME CONSTRAINT "payment_providers_code_key" TO "acquirers_code_key";
ALTER TABLE public."payment_provider_callbacks" RENAME CONSTRAINT "payment_provider_callbacks_pkey" TO "acquirer_callbacks_pkey";
ALTER TABLE public."payment_provider_callbacks" RENAME CONSTRAINT "payment_provider_callbacks_payment_id_fkey" TO "acquirer_callbacks_payment_id_fkey";
ALTER TABLE public."payment_provider_callbacks" RENAME CONSTRAINT "payment_provider_callbacks_attempts_nonnegative" TO "acquirer_callbacks_attempts_nonnegative";
ALTER TABLE public."payment_provider_callbacks" RENAME CONSTRAINT "payment_provider_callbacks_payment_provider_id_fkey" TO "acquirer_callbacks_acquirer_id_fkey";
ALTER TABLE public."payment_provider_callbacks" RENAME CONSTRAINT "payment_provider_callbacks_payment_provider_id_dedupe_key_key" TO "acquirer_callbacks_acquirer_id_dedupe_key_key";
ALTER TYPE public.verification_method RENAME VALUE 'provider_kyc' TO 'partner_kyc';
ALTER TYPE public.ledger_account_type RENAME VALUE 'payment_provider_receivable' TO 'acquirer_receivable';
ALTER TYPE public.ledger_account_type RENAME VALUE 'safeguarding_asset' TO 'partner_safeguard';
ALTER TABLE public."wallets" RENAME COLUMN "payment_provider_id" TO "held_by";
ALTER TABLE public."settlements" RENAME COLUMN "merchant_payment_provider_account_id" TO "merchant_acquirer_account_id";
ALTER TABLE public."settlements" RENAME COLUMN "payment_provider_id" TO "acquirer_id";
ALTER TABLE public."settlement_lines" RENAME COLUMN "provider_transaction_reference" TO "acquirer_txn_id";
ALTER TABLE public."refunds" RENAME COLUMN "merchant_payment_provider_account_id" TO "merchant_acquirer_account_id";
ALTER TABLE public."refunds" RENAME COLUMN "payment_provider_id" TO "acquirer_id";
ALTER TABLE public."refunds" RENAME COLUMN "provider_refund_reference" TO "acquirer_ref";
ALTER TABLE public."reconciliation_runs" RENAME COLUMN "provider_reported_minor" TO "partner_reported_minor";
ALTER TABLE public."reconciliation_runs" RENAME COLUMN "payment_provider_id" TO "partner_id";
ALTER TABLE public."payouts" RENAME COLUMN "merchant_payment_provider_account_id" TO "merchant_acquirer_account_id";
ALTER TABLE public."payouts" RENAME COLUMN "payment_provider_id" TO "acquirer_id";
ALTER TABLE public."payouts" RENAME COLUMN "provider_transfer_reference" TO "partner_ref";
ALTER TABLE public."payments" RENAME COLUMN "merchant_payment_provider_account_id" TO "merchant_acquirer_account_id";
ALTER TABLE public."payments" RENAME COLUMN "provider_authorization_code" TO "acquirer_auth_code";
ALTER TABLE public."payments" RENAME COLUMN "provider_transaction_reference" TO "acquirer_txn_id";
ALTER TABLE public."payments" RENAME COLUMN "payment_provider_id" TO "acquirer_id";
ALTER TABLE public."merchant_verifications" RENAME COLUMN "payment_provider_id" TO "acquirer_id";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME COLUMN "payment_provider_id" TO "acquirer_id";
ALTER TABLE public."ledger_accounts" RENAME COLUMN "payment_provider_id" TO "acquirer_id";
ALTER TABLE public."bank_account_verifications" RENAME COLUMN "merchant_payment_provider_account_id" TO "merchant_acquirer_account_id";
ALTER TABLE public."bank_account_verifications" RENAME COLUMN "payment_provider_id" TO "acquirer_id";
ALTER TABLE public."payment_provider_callbacks" RENAME COLUMN "payment_provider_id" TO "acquirer_id";
ALTER SEQUENCE public.payment_providers_id_seq RENAME TO acquirers_id_seq;
ALTER TABLE public."merchant_payment_provider_accounts" RENAME TO "merchant_acquirer_accounts";
ALTER TABLE public."payment_provider_callbacks" RENAME TO "acquirer_callbacks";
ALTER TABLE public."payment_providers" RENAME TO "acquirers";
CREATE OR REPLACE FUNCTION public.bank_verifications_preserve_dispatch()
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
CREATE OR REPLACE FUNCTION public.ledger_check_partner_context()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION public.ledger_require_safeguard_partner()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    IF NEW.type IN ('partner_safeguard', 'acquirer_receivable') AND NEW.acquirer_id IS NULL THEN
        RAISE EXCEPTION 'New partner asset accounts require an explicit partner'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION public.payments_check_capture()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION public.payments_preserve_request()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION public.payouts_check_completion()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION public.payouts_check_reservation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION public.payouts_guard_processing()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION public.payouts_preserve_intent()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION public.reconciliation_preserve_snapshot()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    IF TG_OP <> 'INSERT' THEN
      RAISE EXCEPTION 'Reconciliation snapshots are immutable; record a new run for review' USING ERRCODE = '23514';
    END IF;
    IF NEW.request_hash IS NULL OR NEW.currency IS NULL OR NEW.currency !~ '^[A-Z]{3}$'
      OR NEW.run_key IS NULL OR NEW.run_key !~ '^[!-~]{1,255}$'
      OR NEW.statement_reference IS NULL OR NEW.statement_reference !~ '^[!-~]{1,255}$'
      OR NEW.statement_as_of IS NULL OR NOT isfinite(NEW.statement_as_of)
      OR NEW.snapshot_at IS NULL OR NOT isfinite(NEW.snapshot_at) OR NEW.statement_as_of > NEW.snapshot_at
      OR NEW.run_date IS DISTINCT FROM (NEW.statement_as_of AT TIME ZONE 'UTC')::date
      OR NEW.ledger_receivable_minor IS NULL OR NEW.ledger_receivable_minor < 0
      OR NEW.ledger_safeguard_minor < 0 OR NEW.ledger_liabilities_minor < 0 OR NEW.partner_reported_minor < 0
      OR NEW.cache_issue_count IS NULL OR NEW.cache_issue_count < 0
      OR NEW.configuration_issue_count IS NULL OR NEW.configuration_issue_count < 0
      OR NEW.unallocated_asset_minor IS NULL OR NEW.unallocated_asset_minor < 0
      OR NEW.unallocated_liabilities_minor IS NULL OR NEW.unallocated_liabilities_minor < 0
      OR NEW.journal_entry_count IS NULL OR NEW.journal_entry_count < 0
      OR NEW.high_water_entry_id IS NULL OR NEW.high_water_entry_id < 0 OR NEW.report <> '{}'::jsonb THEN
      RAISE EXCEPTION 'Reconciliation run requires a complete normalized snapshot and statement' USING ERRCODE = '23514';
    END IF;
    NEW.created_at := clock_timestamp();
    RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION public.refunds_check_reservation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION public.refunds_preserve_request()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION public.settlements_check_posting()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    target_id UUID;
    header public.settlements%ROWTYPE;
    journal public.ledger_transactions%ROWTYPE;
    line public.settlement_lines%ROWTYPE;
    payment public.payments%ROWTYPE;
    line_count BIGINT;
    gross NUMERIC;
    fees NUMERIC;
    n BIGINT;
    receivable_count BIGINT;
    safeguard_count BIGINT;
    pending_count BIGINT;
    available_count BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'settlements' THEN target_id := NEW.id;
    ELSIF TG_TABLE_NAME = 'settlement_lines' THEN target_id := NEW.settlement_id;
    ELSE
      IF TG_TABLE_NAME = 'ledger_entries' THEN
        SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
      ELSE journal := NEW; END IF;
      SELECT settlement_id INTO target_id FROM public.settlement_lines WHERE posting_transaction_id = journal.id;
      IF target_id IS NULL AND journal.type = 'payment_settled' THEN
        RAISE EXCEPTION 'Settlement journal must link to one confirmed settlement line' USING ERRCODE = '23514';
      END IF;
      IF target_id IS NULL AND journal.reversal_of IS NOT NULL THEN
        SELECT settlement_id INTO target_id FROM public.settlement_lines WHERE posting_transaction_id = journal.reversal_of;
      END IF;
    END IF;
    IF target_id IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO header FROM public.settlements WHERE id = target_id;
    IF NOT FOUND OR header.request_hash IS NULL THEN RETURN NULL; END IF;
    SELECT COUNT(*), COALESCE(SUM(amount_minor), 0), COALESCE(SUM(fee_minor), 0)
      INTO line_count, gross, fees FROM public.settlement_lines WHERE settlement_id = header.id;
    IF line_count < 1 OR line_count > 50 OR gross <> header.gross_minor OR fees <> header.fees_minor
      OR gross - fees <> header.net_minor THEN
      RAISE EXCEPTION 'Confirmed settlement totals must exactly match 1-50 full payment lines' USING ERRCODE = '23514';
    END IF;
    FOR line IN SELECT * FROM public.settlement_lines WHERE settlement_id = header.id LOOP
      SELECT * INTO payment FROM public.payments WHERE id = line.payment_id;
      IF NOT FOUND OR payment.request_hash IS NULL OR payment.status <> 'succeeded' OR payment.capture_transaction_id IS NULL
        OR payment.amount_refunded_minor <> 0 OR payment.merchant_id <> header.merchant_id OR payment.acquirer_id <> header.acquirer_id
        OR payment.mode IS DISTINCT FROM header.mode OR payment.currency <> header.currency
        OR payment.wallet_id IS DISTINCT FROM header.wallet_id
        OR payment.merchant_acquirer_account_id IS DISTINCT FROM header.merchant_acquirer_account_id
        OR payment.acquirer_txn_id IS DISTINCT FROM line.acquirer_txn_id OR payment.amount_minor <> line.amount_minor THEN
        RAISE EXCEPTION 'Settlement line does not match its captured payment and partner context' USING ERRCODE = '23514';
      END IF;
      IF EXISTS (SELECT 1 FROM public.settlement_lines WHERE payment_id = line.payment_id AND id <> line.id) THEN
        RAISE EXCEPTION 'Payment already appears in settlement history; reconciliation is required' USING ERRCODE = '23514';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.ledger_transactions WHERE id = line.posting_transaction_id
        AND type = 'payment_settled' AND payment_id = line.payment_id AND merchant_id = header.merchant_id
        AND mode = header.mode AND reversal_of IS NULL)
        OR EXISTS (SELECT 1 FROM public.ledger_transactions WHERE reversal_of = line.posting_transaction_id) THEN
        RAISE EXCEPTION 'Settlement requires its immutable payment settlement journal' USING ERRCODE = '23514';
      END IF;
      SELECT COUNT(*),
        COUNT(*) FILTER(WHERE a.type = 'acquirer_receivable' AND a.acquirer_id = header.acquirer_id AND a.wallet_id IS NULL
          AND a.normal_balance = 'debit' AND NOT a.allow_negative AND e.direction = 'credit' AND e.amount_minor = line.amount_minor
          AND a.mode = header.mode AND a.currency = header.currency AND e.currency = header.currency),
        COUNT(*) FILTER(WHERE a.type = 'partner_safeguard' AND a.acquirer_id = header.acquirer_id AND a.wallet_id IS NULL
          AND a.normal_balance = 'debit' AND NOT a.allow_negative AND e.direction = 'debit' AND e.amount_minor = line.amount_minor - line.fee_minor
          AND a.mode = header.mode AND a.currency = header.currency AND e.currency = header.currency),
        COUNT(*) FILTER(WHERE a.type = 'merchant_pending' AND a.wallet_id = header.wallet_id
          AND a.normal_balance = 'credit' AND NOT a.allow_negative AND e.direction = 'debit' AND e.amount_minor = line.amount_minor
          AND a.mode = header.mode AND a.currency = header.currency AND e.currency = header.currency),
        COUNT(*) FILTER(WHERE a.type = 'merchant_available' AND a.wallet_id = header.wallet_id
          AND a.normal_balance = 'credit' AND NOT a.allow_negative AND e.direction = 'credit' AND e.amount_minor = line.amount_minor - line.fee_minor
          AND a.mode = header.mode AND a.currency = header.currency AND e.currency = header.currency)
        INTO n, receivable_count, safeguard_count, pending_count, available_count
      FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id = e.account_id
      WHERE e.transaction_id = line.posting_transaction_id;
      IF n <> 4 OR receivable_count <> 1 OR safeguard_count <> 1 OR pending_count <> 1 OR available_count <> 1 THEN
        RAISE EXCEPTION 'Settlement must post exact gross receivable/pending and net safeguard/available amounts' USING ERRCODE = '23514';
      END IF;
    END LOOP;
    RETURN NULL;
END $function$;
CREATE OR REPLACE FUNCTION public.settlements_guard_confirmation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    header public.settlements%ROWTYPE;
BEGIN
    IF TG_OP <> 'INSERT' THEN
      RAISE EXCEPTION 'Settlement history is immutable; corrections require a separate accounting workflow' USING ERRCODE = '23514';
    END IF;
    IF TG_TABLE_NAME = 'settlements' THEN
      IF NEW.request_hash IS NULL OR NEW.mode IS NULL OR NEW.wallet_id IS NULL OR NEW.merchant_acquirer_account_id IS NULL
        OR NEW.provider_reference IS NULL OR NEW.provider_reference !~ '^[!-~]{1,255}$'
        OR NEW.confirmation_source IS NULL OR NEW.confirmation_source NOT IN ('partner_report', 'reconciliation')
        OR NEW.settled_at IS NULL OR NOT isfinite(NEW.settled_at)
        OR NOT isfinite(NEW.period_start) OR NOT isfinite(NEW.period_end) OR NEW.period_start > NEW.period_end
        OR NEW.gross_minor <= 0 OR NEW.fees_minor < 0 OR NEW.net_minor <= 0 OR NEW.report_file_key IS NOT NULL THEN
        RAISE EXCEPTION 'New settlements require normalized confirmed totals, routing and references' USING ERRCODE = '23514';
      END IF;
      NEW.created_at := statement_timestamp();
    ELSE
      SELECT * INTO header FROM public.settlements WHERE id = NEW.settlement_id FOR KEY SHARE;
      IF NOT FOUND OR header.request_hash IS NULL OR NEW.payment_id IS NULL OR NOT NEW.matched
        OR NEW.posting_transaction_id IS NULL OR NEW.amount_minor <= 0 OR NEW.fee_minor < 0
        OR NEW.fee_minor >= NEW.amount_minor THEN
        RAISE EXCEPTION 'Settlement lines require a matched full payment and its journal' USING ERRCODE = '23514';
      END IF;
    END IF;
    RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION public.wallet_preserve_partner()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    IF NEW.held_by IS DISTINCT FROM OLD.held_by THEN
        RAISE EXCEPTION 'Wallet safeguarding partner is immutable'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $function$;
COMMENT ON COLUMN public.bank_accounts.verified IS '@deprecated Legacy flag only. Payout eligibility requires a matching partner/mode bank_account_verifications result and an active account.';
