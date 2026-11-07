CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS citext;    -- case-insensitive emails

-- ---------------------------------------------------------------------
-- ENUMS
-- ---------------------------------------------------------------------
CREATE TYPE merchant_type      AS ENUM ('auto_entrepreneur', 'company');
CREATE TYPE merchant_status    AS ENUM ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'suspended');
CREATE TYPE document_type      AS ENUM ('national_id_front', 'national_id_back', 'ae_card', 'rib', 'rc_extract', 'statuts', 'ice_certificate');
CREATE TYPE document_status    AS ENUM ('uploaded', 'ai_checking', 'ai_passed', 'ai_flagged', 'approved', 'rejected');
CREATE TYPE env_mode           AS ENUM ('test', 'live');
CREATE TYPE payment_status     AS ENUM ('created', 'pending', 'succeeded', 'failed', 'canceled', 'refunded', 'partially_refunded');
CREATE TYPE refund_status      AS ENUM ('pending', 'succeeded', 'failed');
CREATE TYPE delivery_status    AS ENUM ('pending', 'succeeded', 'failed', 'gave_up');
CREATE TYPE member_role        AS ENUM ('owner', 'admin', 'developer', 'viewer');

-- ---------------------------------------------------------------------
-- 1. IDENTITY & MERCHANTS
-- ---------------------------------------------------------------------
CREATE TABLE users (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email          CITEXT UNIQUE NOT NULL,
    phone          TEXT,
    password_hash  TEXT NOT NULL,
    full_name      TEXT NOT NULL,
    preferred_lang TEXT NOT NULL DEFAULT 'fr',  -- 'fr' | 'ar' | 'ary' (Darija) | 'en'
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE merchants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type            merchant_type   NOT NULL,
    status          merchant_status NOT NULL DEFAULT 'draft',
    legal_name      TEXT NOT NULL,
    display_name    TEXT NOT NULL,           -- shown on checkout
    ice             TEXT,                    -- companies & AE
    rc_number       TEXT,                    -- companies
    ae_number       TEXT,                    -- auto-entrepreneurs
    activity        TEXT,                    -- e.g. 'training', 'ecommerce'
    city            TEXT,
    logo_url        TEXT,
    approved_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT legal_id_present CHECK (
        (type = 'company'           AND rc_number IS NOT NULL) OR
        (type = 'auto_entrepreneur' AND ae_number IS NOT NULL) OR
        status = 'draft'
    )
);

CREATE TABLE merchant_members (
    merchant_id  UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES users(id)     ON DELETE CASCADE,
    role         member_role NOT NULL DEFAULT 'owner',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (merchant_id, user_id)
);

-- ---------------------------------------------------------------------
-- 2. ONBOARDING / KYC  (AI pre-checks, partner decides)
-- ---------------------------------------------------------------------
CREATE TABLE kyc_documents (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id     UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    type            document_type   NOT NULL,
    status          document_status NOT NULL DEFAULT 'uploaded',
    storage_key     TEXT NOT NULL,           -- object storage path (encrypted bucket, hosted in Morocco)
    sha256          TEXT NOT NULL,           -- detect re-uploads of same file
    ai_model        TEXT,                    -- e.g. 'gemma-3-27b-it@2026-10'
    ai_result       JSONB,                   -- extracted fields + issues found
    ai_confidence   NUMERIC(4,3),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Example ai_result:
-- {"extracted": {"full_name": "SALMA ...", "cin": "BK...", "rib_holder": "SALMA ..."},
--  "issues": [{"code": "NAME_MISMATCH", "msg": "RIB holder ≠ ID name"}]}

-- Final decision is human / partner, never the model alone.
CREATE TABLE onboarding_decisions (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id  UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    decision     merchant_status NOT NULL CHECK (decision IN ('approved', 'rejected', 'suspended')),
    decided_by   TEXT NOT NULL,              -- 'partner:attijari_payment' | 'staff:<user_id>'
    reason       TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE bank_accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id     UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    holder_name     TEXT NOT NULL,
    bank_name       TEXT,
    rib_encrypted   BYTEA NOT NULL,          -- 24-digit RIB, app-level encryption
    rib_last4       CHAR(4) NOT NULL,        -- safe to display
    verified        BOOLEAN NOT NULL DEFAULT false,
    is_default      BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 3. DEVELOPER ACCESS
-- ---------------------------------------------------------------------
CREATE TABLE api_keys (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id  UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    mode         env_mode NOT NULL,
    prefix       TEXT NOT NULL,              -- e.g. 'sk_test_ab12' (shown in UI)
    key_hash     TEXT NOT NULL UNIQUE,       -- store only the hash
    last_used_at TIMESTAMPTZ,
    revoked_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 4. ACQUIRERS (multi-acquirer ready)
-- ---------------------------------------------------------------------
CREATE TABLE acquirers (
    id         SMALLSERIAL PRIMARY KEY,
    code       TEXT UNIQUE NOT NULL,         -- 'cmi_test', 'attijari_payment', 'payzone' ...
    name       TEXT NOT NULL,
    active     BOOLEAN NOT NULL DEFAULT true
);

-- Merchant's account at a given acquirer (partner-issued IDs / credentials)
CREATE TABLE merchant_acquirer_accounts (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id           UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    acquirer_id           SMALLINT NOT NULL REFERENCES acquirers(id),
    mode                  env_mode NOT NULL,
    external_merchant_id  TEXT NOT NULL,     -- id given by the acquirer
    credentials_encrypted BYTEA,             -- store keys / hash secret, encrypted
    active                BOOLEAN NOT NULL DEFAULT true,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (merchant_id, acquirer_id, mode)
);

-- ---------------------------------------------------------------------
-- 5. PAYMENTS
-- ---------------------------------------------------------------------
CREATE TABLE payment_links (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id   UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    mode          env_mode NOT NULL,
    slug          TEXT UNIQUE NOT NULL,      -- pay.example.ma/l/<slug>  (shared on WhatsApp)
    title         TEXT NOT NULL,
    amount_minor  BIGINT CHECK (amount_minor > 0),  -- NULL = customer enters amount
    currency      CHAR(3) NOT NULL DEFAULT 'MAD',
    active        BOOLEAN NOT NULL DEFAULT true,
    expires_at    TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payments (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id             UUID NOT NULL REFERENCES merchants(id),
    acquirer_id             SMALLINT NOT NULL REFERENCES acquirers(id),
    payment_link_id         UUID REFERENCES payment_links(id),
    mode                    env_mode NOT NULL,
    status                  payment_status NOT NULL DEFAULT 'created',
    amount_minor            BIGINT NOT NULL CHECK (amount_minor > 0),
    amount_refunded_minor   BIGINT NOT NULL DEFAULT 0 CHECK (amount_refunded_minor >= 0),
    currency                CHAR(3) NOT NULL DEFAULT 'MAD',
    order_ref               TEXT NOT NULL,   -- the oid we send to the gateway (unique per acquirer)
    acquirer_txn_id         TEXT,            -- transaction id returned by acquirer
    acquirer_auth_code      TEXT,
    failure_code            TEXT,
    failure_message         TEXT,
    customer_email          TEXT,
    customer_phone          TEXT,
    description             TEXT,
    metadata                JSONB NOT NULL DEFAULT '{}',
    succeeded_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    version                 INT NOT NULL DEFAULT 0,   -- optimistic locking for status updates
    UNIQUE (acquirer_id, order_ref),
    CHECK (amount_refunded_minor <= amount_minor)
);
CREATE INDEX payments_merchant_created_idx ON payments (merchant_id, created_at DESC);
CREATE INDEX payments_status_idx           ON payments (status) WHERE status IN ('created', 'pending');

-- Append-only history of every status change (audit + debugging + reconciliation)
CREATE TABLE payment_events (
    id           BIGSERIAL PRIMARY KEY,
    payment_id   UUID NOT NULL REFERENCES payments(id),
    from_status  payment_status,
    to_status    payment_status NOT NULL,
    source       TEXT NOT NULL,              -- 'api' | 'acquirer_callback' | 'reconciliation' | 'staff'
    data         JSONB NOT NULL DEFAULT '{}',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payment_events_payment_idx ON payment_events (payment_id, id);

-- Our own branded checkout. Card details are still entered on the
-- acquirer's hosted / 3-D Secure page (or its hosted fields, if offered),
-- so card data never touches our servers.
CREATE TYPE checkout_status AS ENUM ('open', 'redirected', 'complete', 'expired', 'canceled');

CREATE TABLE checkout_sessions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id       UUID NOT NULL REFERENCES merchants(id),
    mode              env_mode NOT NULL,
    status            checkout_status NOT NULL DEFAULT 'open',
    payment_link_id   UUID REFERENCES payment_links(id),    -- set when opened from a link
    payment_id        UUID REFERENCES payments(id),         -- set when the customer clicks "Pay"
    public_token      TEXT UNIQUE NOT NULL,                 -- checkout.example.ma/c/<token>
    amount_minor      BIGINT NOT NULL CHECK (amount_minor > 0),
    currency          CHAR(3) NOT NULL DEFAULT 'MAD',
    locale            TEXT NOT NULL DEFAULT 'fr',           -- 'fr' | 'ar' | 'ary' | 'en'
    customer_email    TEXT,
    customer_phone    TEXT,
    customer_name     TEXT,
    success_url       TEXT,                                 -- merchant's site after success
    cancel_url        TEXT,
    branding          JSONB NOT NULL DEFAULT '{}',          -- {"color": "#...", "logo_url": "..."}
    metadata          JSONB NOT NULL DEFAULT '{}',
    expires_at        TIMESTAMPTZ NOT NULL DEFAULT now() + interval '24 hours',
    completed_at      TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX checkout_sessions_merchant_idx ON checkout_sessions (merchant_id, created_at DESC);

CREATE TABLE checkout_line_items (
    id                  BIGSERIAL PRIMARY KEY,
    checkout_session_id UUID NOT NULL REFERENCES checkout_sessions(id) ON DELETE CASCADE,
    name                TEXT NOT NULL,                      -- e.g. 'DET Level 3 — 1 month'
    quantity            INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_amount_minor   BIGINT NOT NULL CHECK (unit_amount_minor >= 0),
    image_url           TEXT
);

CREATE TABLE refunds (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id       UUID NOT NULL REFERENCES payments(id),
    amount_minor     BIGINT NOT NULL CHECK (amount_minor > 0),
    status           refund_status NOT NULL DEFAULT 'pending',
    reason           TEXT,
    acquirer_ref     TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 6. IDEMPOTENCY — the way IN
-- ---------------------------------------------------------------------
-- a) Merchant API requests: same Idempotency-Key => same response, no double payment
CREATE TABLE idempotency_keys (
    merchant_id     UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    key             TEXT NOT NULL,
    request_method  TEXT NOT NULL,
    request_path    TEXT NOT NULL,
    request_hash    TEXT NOT NULL,           -- reject same key with a different body (409)
    locked_at       TIMESTAMPTZ,             -- set while the first request is in flight
    response_code   INT,
    response_body   JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (merchant_id, key)
);
-- Clean up keys older than 24h with a scheduled job.

-- b) Acquirer callbacks: store raw, dedupe, then process asynchronously in a worker
CREATE TABLE acquirer_callbacks (
    id               BIGSERIAL PRIMARY KEY,
    acquirer_id      SMALLINT NOT NULL REFERENCES acquirers(id),
    dedupe_key       TEXT NOT NULL,          -- e.g. order_ref + acquirer status + txn id
    payment_id       UUID REFERENCES payments(id),
    raw_body         TEXT NOT NULL,
    headers          JSONB NOT NULL DEFAULT '{}',
    signature_valid  BOOLEAN NOT NULL,       -- hash verified BEFORE trusting anything
    received_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at     TIMESTAMPTZ,
    process_error    TEXT,
    UNIQUE (acquirer_id, dedupe_key)         -- duplicate callback => INSERT ... ON CONFLICT DO NOTHING
);

-- ---------------------------------------------------------------------
-- 7. EVENTS & WEBHOOKS — the way OUT (transactional outbox)
-- ---------------------------------------------------------------------
-- Written in the SAME transaction as the payment status change,
-- then a worker publishes it to the queue. No lost or phantom events.
CREATE TABLE events (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id  UUID NOT NULL REFERENCES merchants(id),
    mode         env_mode NOT NULL,
    type         TEXT NOT NULL,              -- 'payment.succeeded', 'payment.failed', 'merchant.approved' ...
    data         JSONB NOT NULL,             -- snapshot of the object
    published_at TIMESTAMPTZ,                -- NULL = still in the outbox
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX events_outbox_idx ON events (created_at) WHERE published_at IS NULL;

CREATE TABLE webhook_endpoints (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id     UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    mode            env_mode NOT NULL,
    url             TEXT NOT NULL,
    secret_encrypted BYTEA NOT NULL,         -- used to sign payloads (HMAC-SHA256)
    event_types     TEXT[] NOT NULL DEFAULT '{*}',
    active          BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE webhook_deliveries (
    id              BIGSERIAL PRIMARY KEY,
    endpoint_id     UUID NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
    event_id        UUID NOT NULL REFERENCES events(id),
    status          delivery_status NOT NULL DEFAULT 'pending',
    attempt         INT NOT NULL DEFAULT 0,
    next_retry_at   TIMESTAMPTZ,             -- exponential backoff: 1m, 5m, 30m, 2h, 12h...
    response_code   INT,
    response_ms     INT,
    last_error      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (endpoint_id, event_id)           -- one delivery record per event per endpoint
);
CREATE INDEX webhook_retry_idx ON webhook_deliveries (next_retry_at) WHERE status = 'pending';

-- ---------------------------------------------------------------------
-- 8. SETTLEMENT & RECONCILIATION
-- ---------------------------------------------------------------------
-- Import the acquirer's settlement report, match each line to a payment.
CREATE TABLE settlements (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id       UUID NOT NULL REFERENCES merchants(id),
    acquirer_id       SMALLINT NOT NULL REFERENCES acquirers(id),
    period_start      DATE NOT NULL,
    period_end        DATE NOT NULL,
    gross_minor       BIGINT NOT NULL,
    fees_minor        BIGINT NOT NULL,
    net_minor         BIGINT NOT NULL,
    currency          CHAR(3) NOT NULL DEFAULT 'MAD',
    settled_at        TIMESTAMPTZ,           -- money arrived on merchant's bank account
    report_file_key   TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (net_minor = gross_minor - fees_minor)
);

CREATE TABLE settlement_lines (
    id              BIGSERIAL PRIMARY KEY,
    settlement_id   UUID NOT NULL REFERENCES settlements(id) ON DELETE CASCADE,
    payment_id      UUID REFERENCES payments(id),   -- NULL = unmatched line, needs review
    acquirer_txn_id TEXT NOT NULL,
    amount_minor    BIGINT NOT NULL,
    fee_minor       BIGINT NOT NULL DEFAULT 0,
    matched         BOOLEAN NOT NULL DEFAULT false
);

-- ---------------------------------------------------------------------
-- 9. AUDIT
-- ---------------------------------------------------------------------
CREATE TABLE audit_logs (
    id          BIGSERIAL PRIMARY KEY,
    actor       TEXT NOT NULL,               -- 'user:<id>' | 'api_key:<prefix>' | 'system' | 'worker:<name>'
    merchant_id UUID,
    action      TEXT NOT NULL,               -- 'api_key.created', 'bank_account.updated', 'payment.refunded'
    target      TEXT,
    ip          INET,
    data        JSONB NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_merchant_idx ON audit_logs (merchant_id, created_at DESC);

-- =====================================================================
-- Seed for the demo
-- =====================================================================
INSERT INTO acquirers (code, name) VALUES
    ('cmi_test', 'CMI test gateway'),
    ('attijari_payment', 'Attijari Payment (planned)'),
    ('payzone', 'Payzone (planned)');