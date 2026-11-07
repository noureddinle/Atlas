-- Additive wallet and ledger extension to 0001_initial.sql.
-- Tier-limit seed values are the demo values from the supplied schema.

CREATE TYPE wallet_tier          AS ENUM ('level_1', 'level_2', 'level_3');
CREATE TYPE wallet_status        AS ENUM ('active', 'frozen', 'closed');
CREATE TYPE normal_side          AS ENUM ('debit', 'credit');
CREATE TYPE entry_direction      AS ENUM ('debit', 'credit');
CREATE TYPE ledger_account_type  AS ENUM (
    'merchant_available',   -- spendable / withdrawable
    'merchant_pending',     -- paid but not yet settled by the acquirer
    'merchant_reserved',    -- held (dispute, risk review, rolling reserve)
    'partner_safeguard',    -- real money at the licensed partner
    'acquirer_receivable',  -- owed to us by the acquirer, not yet settled
    'payout_clearing',      -- payouts sent, not yet confirmed
    'refund_clearing',      -- refunds sent, not yet confirmed
    'fees_revenue',         -- our fee income
    'adjustments'           -- manual corrections (always with a reason)
);
CREATE TYPE ledger_txn_type AS ENUM (
    'payment_captured', 'payment_settled', 'payout_requested', 'payout_paid',
    'payout_failed', 'refund', 'hold', 'release', 'fee', 'adjustment'
);
CREATE TYPE payout_status AS ENUM ('requested', 'processing', 'paid', 'failed', 'canceled');
CREATE TYPE alert_status  AS ENUM ('open', 'reviewing', 'escalated', 'dismissed');

-- Limits per verification level. Balance caps follow Bank Al-Maghrib's
-- payment-account levels (200 / 5,000 / 20,000 MAD). Monthly and single-
-- transaction limits are placeholders: confirm with the licensed partner.
CREATE TABLE wallet_tier_limits (
    tier                     wallet_tier PRIMARY KEY,
    max_balance_minor        BIGINT NOT NULL,
    max_monthly_in_minor     BIGINT NOT NULL,
    max_single_txn_minor     BIGINT NOT NULL,
    requires_verified_rib    BOOLEAN NOT NULL,
    description              TEXT NOT NULL
);

CREATE TABLE wallets (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id   UUID NOT NULL REFERENCES merchants(id),
    mode          env_mode NOT NULL,
    currency      CHAR(3) NOT NULL DEFAULT 'MAD',
    tier          wallet_tier NOT NULL DEFAULT 'level_1',
    status        wallet_status NOT NULL DEFAULT 'active',
    held_by       SMALLINT REFERENCES acquirers(id),   -- licensed partner holding the funds
    frozen_reason TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (merchant_id, mode, currency)
);

CREATE TABLE ledger_accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code            TEXT UNIQUE NOT NULL,     -- 'wallet:<id>:available', 'platform:fees_revenue:live'
    type            ledger_account_type NOT NULL,
    normal_balance  normal_side NOT NULL,
    wallet_id       UUID REFERENCES wallets(id),   -- NULL for platform accounts
    mode            env_mode NOT NULL,
    currency        CHAR(3) NOT NULL DEFAULT 'MAD',
    allow_negative  BOOLEAN NOT NULL DEFAULT false,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (
        (type IN ('merchant_available', 'merchant_pending', 'merchant_reserved') AND wallet_id IS NOT NULL)
        OR (type NOT IN ('merchant_available', 'merchant_pending', 'merchant_reserved') AND wallet_id IS NULL)
    ),
    UNIQUE (wallet_id, type)
);

-- One business event = one ledger transaction = 2+ entries that balance.
CREATE TABLE ledger_transactions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type             ledger_txn_type NOT NULL,
    mode             env_mode NOT NULL,
    idempotency_key  TEXT UNIQUE NOT NULL,    -- e.g. 'payment_settled:<payment_id>' — never post twice
    payment_id       UUID REFERENCES payments(id),
    payout_id        UUID,                    -- FK added below (payouts defined after)
    refund_id        UUID REFERENCES refunds(id),
    description      TEXT,
    created_by       TEXT NOT NULL,           -- 'worker:settlement' | 'staff:<user_id>' ...
    posted_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ledger_txn_payment_idx ON ledger_transactions (payment_id);

CREATE TABLE ledger_entries (
    id              BIGSERIAL PRIMARY KEY,
    transaction_id  UUID NOT NULL REFERENCES ledger_transactions(id),
    account_id      UUID NOT NULL REFERENCES ledger_accounts(id),
    direction       entry_direction NOT NULL,
    amount_minor    BIGINT NOT NULL CHECK (amount_minor > 0),
    currency        CHAR(3) NOT NULL DEFAULT 'MAD',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ledger_entries_account_idx ON ledger_entries (account_id, id);
CREATE INDEX ledger_entries_txn_idx     ON ledger_entries (transaction_id);

-- Cached balance per account, maintained by trigger in the same transaction.
-- The source of truth is always SUM(ledger_entries); this is for fast reads.
CREATE TABLE account_balances (
    account_id     UUID PRIMARY KEY REFERENCES ledger_accounts(id),
    balance_minor  BIGINT NOT NULL DEFAULT 0,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Entries are append-only: corrections are new reversing transactions.
CREATE FUNCTION ledger_entries_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'ledger_entries are append-only (use a reversing transaction)';
END $$;

CREATE TRIGGER ledger_entries_no_update_delete
    BEFORE UPDATE OR DELETE ON ledger_entries
    FOR EACH ROW EXECUTE FUNCTION ledger_entries_immutable();

-- Apply each entry to the cached balance; refuse overdrafts on protected accounts.
CREATE FUNCTION ledger_apply_entry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    acc    ledger_accounts%ROWTYPE;
    delta  BIGINT;
    newbal BIGINT;
BEGIN
    SELECT * INTO acc FROM ledger_accounts WHERE id = NEW.account_id;
    IF acc.currency <> NEW.currency THEN
        RAISE EXCEPTION 'currency mismatch on account %', acc.code;
    END IF;

    delta := CASE
        WHEN acc.normal_balance::text = NEW.direction::text THEN NEW.amount_minor
        ELSE -NEW.amount_minor
    END;

    INSERT INTO account_balances (account_id, balance_minor, updated_at)
    VALUES (NEW.account_id, delta, now())
    ON CONFLICT (account_id) DO UPDATE
        SET balance_minor = account_balances.balance_minor + EXCLUDED.balance_minor,
            updated_at    = now()
    RETURNING balance_minor INTO newbal;

    IF newbal < 0 AND NOT acc.allow_negative THEN
        RAISE EXCEPTION 'insufficient balance on account % (would be %)', acc.code, newbal;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER ledger_entries_apply
    AFTER INSERT ON ledger_entries
    FOR EACH ROW EXECUTE FUNCTION ledger_apply_entry();

-- Every transaction must balance (debits = credits) at COMMIT time.
CREATE FUNCTION ledger_check_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    diff  BIGINT;
    n     INT;
BEGIN
    SELECT COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount_minor ELSE -amount_minor END), 0),
           COUNT(*)
      INTO diff, n
      FROM ledger_entries
     WHERE transaction_id = NEW.transaction_id;

    IF n < 2 OR diff <> 0 THEN
        RAISE EXCEPTION 'ledger transaction % is unbalanced (entries=%, debit-credit=%)',
            NEW.transaction_id, n, diff;
    END IF;
    RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER ledger_entries_balanced
    AFTER INSERT ON ledger_entries
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION ledger_check_balanced();

-- Withdrawals from a wallet to the merchant's verified bank account.
CREATE TABLE payouts (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id       UUID NOT NULL REFERENCES merchants(id),
    wallet_id         UUID NOT NULL REFERENCES wallets(id),
    bank_account_id   UUID NOT NULL REFERENCES bank_accounts(id),
    mode              env_mode NOT NULL,
    status            payout_status NOT NULL DEFAULT 'requested',
    amount_minor      BIGINT NOT NULL CHECK (amount_minor > 0),
    fee_minor         BIGINT NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
    currency          CHAR(3) NOT NULL DEFAULT 'MAD',
    idempotency_key   TEXT NOT NULL,
    partner_ref       TEXT,                  -- transfer reference from the licensed partner
    failure_reason    TEXT,
    requested_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    paid_at           TIMESTAMPTZ,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (merchant_id, idempotency_key)
);
CREATE INDEX payouts_wallet_idx ON payouts (wallet_id, requested_at DESC);

ALTER TABLE ledger_transactions
    ADD CONSTRAINT ledger_transactions_payout_fk FOREIGN KEY (payout_id) REFERENCES payouts(id);

-- Daily check: what we owe merchants (ledger) vs what the partner holds.
CREATE TABLE reconciliation_runs (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_date                 DATE NOT NULL,
    mode                     env_mode NOT NULL,
    partner_id               SMALLINT NOT NULL REFERENCES acquirers(id),
    ledger_liabilities_minor BIGINT NOT NULL,   -- sum of all merchant_* account balances
    ledger_safeguard_minor   BIGINT NOT NULL,   -- partner_safeguard account balance
    partner_reported_minor   BIGINT NOT NULL,   -- balance on the partner's statement
    difference_minor         BIGINT GENERATED ALWAYS AS (partner_reported_minor - ledger_safeguard_minor) STORED,
    status                   TEXT GENERATED ALWAYS AS (
                                 CASE WHEN partner_reported_minor = ledger_safeguard_minor THEN 'ok' ELSE 'mismatch' END
                             ) STORED,
    report                   JSONB NOT NULL DEFAULT '{}',
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (run_date, mode, partner_id)
);

-- Transaction monitoring (AML): rules raise alerts, humans review them.
CREATE TABLE monitoring_alerts (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id            UUID NOT NULL REFERENCES merchants(id),
    wallet_id              UUID REFERENCES wallets(id),
    rule_code              TEXT NOT NULL,     -- 'RAPID_IN_OUT', 'TIER_LIMIT_NEAR', 'MANY_SMALL_DEPOSITS'...
    severity               SMALLINT NOT NULL CHECK (severity BETWEEN 1 AND 5),
    status                 alert_status NOT NULL DEFAULT 'open',
    ledger_transaction_id  UUID REFERENCES ledger_transactions(id),
    payment_id             UUID REFERENCES payments(id),
    payout_id              UUID REFERENCES payouts(id),
    details                JSONB NOT NULL DEFAULT '{}',
    reviewed_by            TEXT,
    reviewed_at            TIMESTAMPTZ,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX monitoring_alerts_open_idx ON monitoring_alerts (created_at) WHERE status IN ('open', 'reviewing');

-- Convenience view for the dashboard: one row per wallet with its three balances.
CREATE VIEW wallet_balances AS
SELECT
    w.id          AS wallet_id,
    w.merchant_id,
    w.mode,
    w.currency,
    w.tier,
    w.status,
    COALESCE(MAX(b.balance_minor) FILTER (WHERE a.type = 'merchant_available'), 0) AS available_minor,
    COALESCE(MAX(b.balance_minor) FILTER (WHERE a.type = 'merchant_pending'),   0) AS pending_minor,
    COALESCE(MAX(b.balance_minor) FILTER (WHERE a.type = 'merchant_reserved'),  0) AS reserved_minor
FROM wallets w
LEFT JOIN ledger_accounts  a ON a.wallet_id = w.id
LEFT JOIN account_balances b ON b.account_id = a.id
GROUP BY w.id;

INSERT INTO wallet_tier_limits (tier, max_balance_minor, max_monthly_in_minor, max_single_txn_minor, requires_verified_rib, description) VALUES
    ('level_1',    20000,   200000,    20000, false, 'Light verification (phone + ID)'),
    ('level_2',   500000,  2000000,   500000, false, 'ID verified'),
    ('level_3',  2000000, 10000000,  2000000, true,  'ID + verified RIB / company documents');

-- Platform ledger accounts (one set per mode). Merchant accounts are created with each wallet.
INSERT INTO ledger_accounts (code, type, normal_balance, mode, allow_negative) VALUES
    ('platform:partner_safeguard:test',   'partner_safeguard',   'debit',  'test', false),
    ('platform:acquirer_receivable:test', 'acquirer_receivable', 'debit',  'test', false),
    ('platform:payout_clearing:test',     'payout_clearing',     'credit', 'test', false),
    ('platform:refund_clearing:test',     'refund_clearing',     'credit', 'test', false),
    ('platform:fees_revenue:test',        'fees_revenue',        'credit', 'test', false),
    ('platform:adjustments:test',         'adjustments',         'credit', 'test', true),
    ('platform:partner_safeguard:live',   'partner_safeguard',   'debit',  'live', false),
    ('platform:acquirer_receivable:live', 'acquirer_receivable', 'debit',  'live', false),
    ('platform:payout_clearing:live',     'payout_clearing',     'credit', 'live', false),
    ('platform:refund_clearing:live',     'refund_clearing',     'credit', 'live', false),
    ('platform:fees_revenue:live',        'fees_revenue',        'credit', 'live', false),
    ('platform:adjustments:live',         'adjustments',         'credit', 'live', true);
