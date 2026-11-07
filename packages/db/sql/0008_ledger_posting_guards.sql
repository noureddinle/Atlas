-- Apply transactionally. Existing journal rows remain unchanged and sealed.
LOCK TABLE public.ledger_transactions, public.ledger_entries
    IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.ledger_transactions
    ADD COLUMN merchant_id UUID REFERENCES public.merchants(id),
    ADD COLUMN request_hash TEXT,
    ADD COLUMN reversal_of UUID REFERENCES public.ledger_transactions(id),
    ADD COLUMN posting_xid xid8,
    ADD CONSTRAINT ledger_transactions_request_hash_format
        CHECK (request_hash IS NULL OR request_hash ~ '^[a-f0-9]{64}$'),
    ADD CONSTRAINT ledger_transactions_reversal_once UNIQUE (reversal_of),
    ADD CONSTRAINT ledger_transactions_reversal_not_self CHECK (reversal_of IS NULL OR reversal_of <> id),
    ADD CONSTRAINT ledger_transactions_reversal_type CHECK (reversal_of IS NULL OR type = 'adjustment');

-- Set the default separately so old rows retain NULL rather than acquiring
-- this migration's transaction ID. NULL posting IDs cannot receive entries.
ALTER TABLE public.ledger_transactions
    ALTER COLUMN posting_xid SET DEFAULT pg_current_xact_id();

CREATE INDEX ledger_transactions_merchant_mode_posted_idx
    ON public.ledger_transactions (merchant_id, mode, posted_at DESC, id DESC);

CREATE FUNCTION public.ledger_prepare_posting()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    original public.ledger_transactions%ROWTYPE;
BEGIN
    IF NEW.request_hash IS NULL THEN
        RAISE EXCEPTION 'New ledger postings require a request fingerprint'
            USING ERRCODE = '23514';
    END IF;

    NEW.posting_xid := pg_current_xact_id();
    NEW.posted_at := statement_timestamp();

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

CREATE TRIGGER ledger_transactions_prepare_posting
    BEFORE INSERT ON public.ledger_transactions
    FOR EACH ROW EXECUTE FUNCTION public.ledger_prepare_posting();

CREATE FUNCTION public.ledger_guard_entry_posting()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    posting public.ledger_transactions%ROWTYPE;
    account_wallet UUID;
    wallet_merchant UUID;
BEGIN
    SELECT * INTO posting FROM public.ledger_transactions
    WHERE id = NEW.transaction_id FOR KEY SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ledger transaction does not exist' USING ERRCODE = '23503';
    END IF;
    IF posting.posting_xid IS DISTINCT FROM pg_current_xact_id() THEN
        RAISE EXCEPTION 'Ledger posting is sealed; create a new transaction'
            USING ERRCODE = '23514';
    END IF;

    SELECT wallet_id INTO account_wallet FROM public.ledger_accounts WHERE id = NEW.account_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ledger account does not exist' USING ERRCODE = '23503';
    END IF;
    IF account_wallet IS NOT NULL THEN
        SELECT merchant_id INTO wallet_merchant FROM public.wallets WHERE id = account_wallet;
        IF posting.merchant_id IS DISTINCT FROM wallet_merchant THEN
            RAISE EXCEPTION 'Ledger entry account belongs to another merchant'
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER ledger_entries_guard_posting
    BEFORE INSERT ON public.ledger_entries
    FOR EACH ROW EXECUTE FUNCTION public.ledger_guard_entry_posting();

-- A full reversal is the exact opposite multiset of entries, preserving
-- account, currency and amount. Neither missing nor extra lines are allowed.
CREATE FUNCTION public.ledger_check_reversal()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    target_id UUID;
    reversal RECORD;
BEGIN
    IF TG_TABLE_NAME = 'ledger_transactions' THEN
        target_id := NEW.id;
    ELSE
        target_id := NEW.transaction_id;
    END IF;

    -- Also validate a target's reversal when entries are appended to the target
    -- within its creating transaction, including SET CONSTRAINTS IMMEDIATE.
    FOR reversal IN
        SELECT id, reversal_of FROM public.ledger_transactions
        WHERE (id = target_id AND reversal_of IS NOT NULL) OR reversal_of = target_id
    LOOP
        IF EXISTS (
            WITH expected AS (
                SELECT account_id, currency,
                    (CASE WHEN direction = 'debit' THEN 'credit' ELSE 'debit' END)::public.entry_direction AS direction,
                    amount_minor, COUNT(*) AS copies
                FROM public.ledger_entries WHERE transaction_id = reversal.reversal_of
                GROUP BY 1, 2, 3, 4
            ), actual AS (
                SELECT account_id, currency, direction, amount_minor, COUNT(*) AS copies
                FROM public.ledger_entries WHERE transaction_id = reversal.id
                GROUP BY 1, 2, 3, 4
            )
            SELECT 1 FROM expected FULL JOIN actual
                USING (account_id, currency, direction, amount_minor)
            WHERE expected.copies IS DISTINCT FROM actual.copies
        ) THEN
            RAISE EXCEPTION 'Ledger reversal must exactly invert the original entries'
                USING ERRCODE = '23514';
        END IF;
    END LOOP;
    RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER ledger_transactions_reversal_exact
    AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.ledger_check_reversal();

CREATE CONSTRAINT TRIGGER ledger_entries_reversal_exact
    AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.ledger_check_reversal();

CREATE TRIGGER ledger_transactions_no_truncate
    BEFORE TRUNCATE ON public.ledger_transactions
    FOR EACH STATEMENT EXECUTE FUNCTION public.ledger_reject_mutation();

CREATE TRIGGER ledger_entries_no_truncate
    BEFORE TRUNCATE ON public.ledger_entries
    FOR EACH STATEMENT EXECUTE FUNCTION public.ledger_reject_mutation();
