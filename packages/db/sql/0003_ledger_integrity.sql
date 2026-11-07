-- Run through the migration runner, inside one database transaction.
-- Posting a ledger transaction and its entries must also be atomic.

LOCK TABLE public.bank_accounts, public.wallets, public.ledger_accounts,
    public.ledger_transactions, public.ledger_entries, public.payouts
    IN SHARE ROW EXCLUSIVE MODE;

-- Reject invalid history rather than silently changing financial records.
DO $$
BEGIN
    IF EXISTS (
        SELECT t.id
        FROM public.ledger_transactions AS t
        LEFT JOIN public.ledger_entries AS e ON e.transaction_id = t.id
        GROUP BY t.id
        HAVING COUNT(e.id) < 2
    ) THEN
        RAISE EXCEPTION 'Existing ledger transactions have fewer than two entries'
            USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.ledger_entries
        GROUP BY transaction_id, currency
        HAVING SUM(CASE WHEN direction = 'debit' THEN amount_minor ELSE -amount_minor END) <> 0
    ) THEN
        RAISE EXCEPTION 'Existing ledger entries do not balance per currency'
            USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.ledger_entries AS e
        JOIN public.ledger_transactions AS t ON t.id = e.transaction_id
        JOIN public.ledger_accounts AS a ON a.id = e.account_id
        WHERE t.mode <> a.mode OR e.currency <> a.currency
    ) THEN
        RAISE EXCEPTION 'Existing ledger entries have inconsistent mode or currency'
            USING ERRCODE = '23514';
    END IF;
END $$;

-- Composite foreign keys keep ownership, mode and currency consistent.
ALTER TABLE public.wallets
    ADD CONSTRAINT wallets_id_mode_currency_key
        UNIQUE (id, mode, currency),
    ADD CONSTRAINT wallets_id_merchant_mode_currency_key
        UNIQUE (id, merchant_id, mode, currency);

ALTER TABLE public.bank_accounts
    ADD CONSTRAINT bank_accounts_id_merchant_key
        UNIQUE (id, merchant_id);

ALTER TABLE public.ledger_accounts
    ADD CONSTRAINT ledger_accounts_wallet_context_fk
        FOREIGN KEY (wallet_id, mode, currency)
        REFERENCES public.wallets (id, mode, currency);

ALTER TABLE public.payouts
    ADD CONSTRAINT payouts_wallet_context_fk
        FOREIGN KEY (wallet_id, merchant_id, mode, currency)
        REFERENCES public.wallets (id, merchant_id, mode, currency),
    ADD CONSTRAINT payouts_bank_account_owner_fk
        FOREIGN KEY (bank_account_id, merchant_id)
        REFERENCES public.bank_accounts (id, merchant_id);

CREATE INDEX payouts_bank_account_owner_idx
    ON public.payouts (bank_account_id, merchant_id);

-- Preserve the identities used when entries and cached balances were posted.
CREATE FUNCTION public.ledger_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Ledger records are immutable; use a reversing transaction'
        USING ERRCODE = '23514';
END $$;

CREATE TRIGGER ledger_transactions_no_update_delete
    BEFORE UPDATE OR DELETE ON public.ledger_transactions
    FOR EACH ROW EXECUTE FUNCTION public.ledger_reject_mutation();

CREATE TRIGGER ledger_accounts_no_update
    BEFORE UPDATE ON public.ledger_accounts
    FOR EACH ROW EXECUTE FUNCTION public.ledger_reject_mutation();

CREATE FUNCTION public.wallet_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF ROW(NEW.id, NEW.merchant_id, NEW.mode, NEW.currency)
        IS DISTINCT FROM ROW(OLD.id, OLD.merchant_id, OLD.mode, OLD.currency)
    THEN
        RAISE EXCEPTION 'Wallet identity, owner, mode and currency are immutable'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END $$;

CREATE TRIGGER wallets_preserve_identity
    BEFORE UPDATE ON public.wallets
    FOR EACH ROW EXECUTE FUNCTION public.wallet_preserve_identity();

CREATE OR REPLACE FUNCTION public.ledger_apply_entry()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    transaction_mode public.env_mode;
    account          public.ledger_accounts%ROWTYPE;
    delta            BIGINT;
    new_balance      BIGINT;
BEGIN
    -- Serialize postings to the same transaction without conflicting with
    -- the KEY SHARE lock acquired by the entry's foreign key.
    SELECT mode INTO transaction_mode
    FROM public.ledger_transactions
    WHERE id = NEW.transaction_id
    FOR NO KEY UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ledger transaction does not exist'
            USING ERRCODE = '23503';
    END IF;

    SELECT * INTO account
    FROM public.ledger_accounts
    WHERE id = NEW.account_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ledger account does not exist'
            USING ERRCODE = '23503';
    END IF;

    IF transaction_mode <> account.mode THEN
        RAISE EXCEPTION 'Ledger transaction and account modes must match'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.currency <> account.currency THEN
        RAISE EXCEPTION 'Ledger entry and account currencies must match'
            USING ERRCODE = '23514';
    END IF;

    delta := CASE
        WHEN account.normal_balance::text = NEW.direction::text THEN NEW.amount_minor
        ELSE -NEW.amount_minor
    END;

    INSERT INTO public.account_balances (account_id, balance_minor, updated_at)
    VALUES (NEW.account_id, delta, now())
    ON CONFLICT (account_id) DO UPDATE
        SET balance_minor = account_balances.balance_minor + EXCLUDED.balance_minor,
            updated_at = now()
    RETURNING balance_minor INTO new_balance;

    IF new_balance < 0 AND NOT account.allow_negative THEN
        RAISE EXCEPTION 'Ledger entry would cause insufficient balance'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.ledger_check_balanced()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    target_transaction_id UUID;
    entry_count           BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'ledger_transactions' THEN
        target_transaction_id := NEW.id;
    ELSE
        target_transaction_id := NEW.transaction_id;
    END IF;

    SELECT COUNT(*) INTO entry_count
    FROM public.ledger_entries
    WHERE transaction_id = target_transaction_id;

    IF entry_count < 2 THEN
        RAISE EXCEPTION 'Ledger transactions require at least two entries'
            USING ERRCODE = '23514';
    END IF;

    -- SUM(bigint) returns numeric, avoiding overflow of the aggregate.
    IF EXISTS (
        SELECT 1
        FROM public.ledger_entries
        WHERE transaction_id = target_transaction_id
        GROUP BY currency
        HAVING SUM(CASE WHEN direction = 'debit' THEN amount_minor ELSE -amount_minor END) <> 0
    ) THEN
        RAISE EXCEPTION 'Ledger transactions must balance per currency'
            USING ERRCODE = '23514';
    END IF;

    RETURN NULL;
END $$;

-- The existing entry trigger uses the replaced function above. Checking the
-- header as well closes the gap where a transaction had no entries at all.
CREATE CONSTRAINT TRIGGER ledger_transactions_balanced
    AFTER INSERT ON public.ledger_transactions
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.ledger_check_balanced();
