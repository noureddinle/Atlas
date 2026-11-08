LOCK TABLE public.ledger_transactions, public.ledger_entries, public.reconciliation_runs IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.reconciliation_runs
    DROP CONSTRAINT reconciliation_runs_run_date_mode_partner_id_key,
    ADD COLUMN currency CHAR(3),
    ADD COLUMN run_key TEXT,
    ADD COLUMN request_hash TEXT,
    ADD COLUMN statement_reference TEXT,
    ADD COLUMN statement_as_of TIMESTAMPTZ,
    ADD COLUMN snapshot_at TIMESTAMPTZ,
    ADD COLUMN ledger_receivable_minor BIGINT,
    ADD COLUMN cache_issue_count BIGINT,
    ADD COLUMN configuration_issue_count BIGINT,
    ADD COLUMN unallocated_asset_minor BIGINT,
    ADD COLUMN unallocated_liabilities_minor BIGINT,
    ADD COLUMN journal_entry_count BIGINT,
    ADD COLUMN high_water_entry_id BIGINT,
    ADD COLUMN overall_status TEXT GENERATED ALWAYS AS (
      CASE WHEN request_hash IS NULL THEN NULL
        WHEN cache_issue_count > 0 OR configuration_issue_count > 0 OR unallocated_asset_minor > 0 OR unallocated_liabilities_minor > 0 THEN 'integrity_error'
        WHEN partner_reported_minor <> ledger_safeguard_minor
          OR ledger_liabilities_minor::numeric > ledger_safeguard_minor::numeric + ledger_receivable_minor::numeric THEN 'mismatch'
        ELSE 'ok' END
    ) STORED,
    ADD CONSTRAINT reconciliation_runs_fingerprint CHECK(request_hash IS NULL OR request_hash ~ '^[a-f0-9]{64}$');
CREATE UNIQUE INDEX reconciliation_runs_legacy_day_key ON public.reconciliation_runs(run_date, mode, partner_id) WHERE request_hash IS NULL;
CREATE UNIQUE INDEX reconciliation_runs_request_key ON public.reconciliation_runs(partner_id, mode, currency, run_key) WHERE request_hash IS NOT NULL;
CREATE INDEX reconciliation_runs_partner_scope_idx ON public.reconciliation_runs(partner_id, mode, currency, created_at DESC, id DESC);

CREATE FUNCTION public.reconciliation_preserve_snapshot()
RETURNS trigger LANGUAGE plpgsql AS $$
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
END $$;
CREATE TRIGGER reconciliation_runs_preserve_snapshot BEFORE INSERT OR UPDATE OR DELETE ON public.reconciliation_runs
    FOR EACH ROW EXECUTE FUNCTION public.reconciliation_preserve_snapshot();
CREATE TRIGGER reconciliation_runs_no_truncate BEFORE TRUNCATE ON public.reconciliation_runs
    FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();

-- Timestamp after the INSERT acquires its table lock. A posting queued behind
-- a reconciliation barrier cannot later acquire a pre-cutoff statement timestamp.
CREATE OR REPLACE FUNCTION public.ledger_prepare_posting()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    original public.ledger_transactions%ROWTYPE;
BEGIN
    IF NEW.request_hash IS NULL THEN
        RAISE EXCEPTION 'New ledger postings require a request fingerprint'
            USING ERRCODE = '23514';
    END IF;

    NEW.posting_xid := pg_current_xact_id();
    NEW.posted_at := clock_timestamp();

    IF NEW.payment_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.payments
        WHERE id = NEW.payment_id AND merchant_id = NEW.merchant_id AND mode = NEW.mode
    ) THEN
        RAISE EXCEPTION 'Ledger payment reference does not match the posting context'
            USING ERRCODE = '23514';
    END IF;
    IF NEW.payout_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.payouts
        WHERE id = NEW.payout_id AND merchant_id = NEW.merchant_id AND mode = NEW.mode
    ) THEN
        RAISE EXCEPTION 'Ledger payout reference does not match the posting context'
            USING ERRCODE = '23514';
    END IF;
    IF NEW.refund_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.refunds AS r
        JOIN public.payments AS p ON p.id = r.payment_id
        WHERE r.id = NEW.refund_id AND p.merchant_id = NEW.merchant_id AND p.mode = NEW.mode
          AND (NEW.payment_id IS NULL OR NEW.payment_id = r.payment_id)
    ) THEN
        RAISE EXCEPTION 'Ledger refund reference does not match the posting context'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.reversal_of IS NOT NULL THEN
        SELECT * INTO original FROM public.ledger_transactions
        WHERE id = NEW.reversal_of FOR NO KEY UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Original ledger transaction does not exist'
                USING ERRCODE = '23503';
        END IF;
        IF NEW.mode <> original.mode OR NEW.merchant_id IS DISTINCT FROM original.merchant_id THEN
            RAISE EXCEPTION 'Ledger reversal must match the original posting context'
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END $$;
