-- No historical settlement is adopted or credited again.
LOCK TABLE public.settlements, public.settlement_lines, public.payments,
    public.ledger_transactions, public.ledger_entries IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.settlements
    ADD COLUMN mode public.env_mode,
    ADD COLUMN wallet_id UUID,
    ADD COLUMN merchant_acquirer_account_id UUID,
    ADD COLUMN provider_reference TEXT,
    ADD COLUMN confirmation_source TEXT,
    ADD COLUMN request_hash TEXT,
    ADD CONSTRAINT settlements_request_hash_format CHECK(request_hash IS NULL OR request_hash ~ '^[a-f0-9]{64}$'),
    ADD CONSTRAINT settlements_wallet_partner_context_fk FOREIGN KEY(wallet_id, merchant_id, mode, currency, acquirer_id)
      REFERENCES public.wallets(id, merchant_id, mode, currency, held_by),
    ADD CONSTRAINT settlements_partner_account_context_fk FOREIGN KEY(merchant_acquirer_account_id, merchant_id, acquirer_id, mode)
      REFERENCES public.merchant_acquirer_accounts(id, merchant_id, acquirer_id, mode);
CREATE UNIQUE INDEX settlements_provider_reference_key
    ON public.settlements(merchant_id, acquirer_id, mode, provider_reference) WHERE request_hash IS NOT NULL;
CREATE INDEX settlements_merchant_mode_created_idx
    ON public.settlements(merchant_id, mode, created_at DESC, id DESC);
ALTER TABLE public.ledger_transactions ADD CONSTRAINT ledger_transactions_settlement_payment_key UNIQUE(id, payment_id);
ALTER TABLE public.settlement_lines ADD COLUMN posting_transaction_id UUID UNIQUE,
    ADD CONSTRAINT settlement_lines_journal_payment_fk FOREIGN KEY(posting_transaction_id, payment_id)
      REFERENCES public.ledger_transactions(id, payment_id) DEFERRABLE INITIALLY DEFERRED;
CREATE UNIQUE INDEX settlement_lines_payment_once_key ON public.settlement_lines(payment_id)
    WHERE posting_transaction_id IS NOT NULL;

CREATE FUNCTION public.settlements_guard_confirmation()
RETURNS trigger LANGUAGE plpgsql AS $$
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
END $$;
CREATE TRIGGER settlements_guard_confirmation BEFORE INSERT OR UPDATE OR DELETE ON public.settlements
    FOR EACH ROW EXECUTE FUNCTION public.settlements_guard_confirmation();
CREATE TRIGGER settlement_lines_guard_confirmation BEFORE INSERT OR UPDATE OR DELETE ON public.settlement_lines
    FOR EACH ROW EXECUTE FUNCTION public.settlements_guard_confirmation();
CREATE TRIGGER settlements_no_truncate BEFORE TRUNCATE ON public.settlements
    FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();
CREATE TRIGGER settlement_lines_no_truncate BEFORE TRUNCATE ON public.settlement_lines
    FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();

CREATE FUNCTION public.settlements_check_posting()
RETURNS trigger LANGUAGE plpgsql AS $$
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
END $$;
CREATE CONSTRAINT TRIGGER settlements_posting_consistent AFTER INSERT ON public.settlements
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.settlements_check_posting();
CREATE CONSTRAINT TRIGGER settlement_lines_posting_consistent AFTER INSERT ON public.settlement_lines
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.settlements_check_posting();
CREATE CONSTRAINT TRIGGER ledger_settlement_posting_consistent AFTER INSERT ON public.ledger_transactions
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.settlements_check_posting();
CREATE CONSTRAINT TRIGGER ledger_entries_settlement_posting_consistent AFTER INSERT ON public.ledger_entries
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.settlements_check_posting();
