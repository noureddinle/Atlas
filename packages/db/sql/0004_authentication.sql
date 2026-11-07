-- Apply through the migration runner inside one database transaction.
-- Existing users remain unverified; do not infer verification from an email.

ALTER TABLE public.users
    ADD COLUMN email_verified_at TIMESTAMPTZ,
    ADD COLUMN disabled_at TIMESTAMPTZ,
    ADD COLUMN password_changed_at TIMESTAMPTZ,
    ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TYPE public.auth_token_purpose AS ENUM (
    'email_verification',
    'password_reset'
);

-- The browser holds a random opaque token. Persist only its SHA-256 digest.
-- Both idle and absolute expiry must be checked when authenticating a request.
CREATE TABLE public.auth_sessions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token_hash       BYTEA NOT NULL UNIQUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    idle_expires_at  TIMESTAMPTZ NOT NULL,
    expires_at       TIMESTAMPTZ NOT NULL,
    revoked_at       TIMESTAMPTZ,

    CONSTRAINT auth_sessions_token_hash_length
        CHECK (octet_length(token_hash) = 32),
    CONSTRAINT auth_sessions_expiry_order
        CHECK (
            expires_at > created_at
            AND idle_expires_at > created_at
            AND idle_expires_at <= expires_at
        )
);

CREATE INDEX auth_sessions_user_active_idx
    ON public.auth_sessions (user_id, created_at DESC)
    WHERE revoked_at IS NULL;

CREATE INDEX auth_sessions_expiry_idx
    ON public.auth_sessions (expires_at);

-- Email snapshots bind a token to the address it was issued for.
-- Repositories must consume tokens atomically, checking their purpose, expiry,
-- revocation, and the user's current email before changing account state.
CREATE TABLE public.auth_tokens (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    purpose       public.auth_token_purpose NOT NULL,
    token_hash    BYTEA NOT NULL UNIQUE,
    email         CITEXT NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at    TIMESTAMPTZ NOT NULL,
    consumed_at   TIMESTAMPTZ,
    revoked_at    TIMESTAMPTZ,

    CONSTRAINT auth_tokens_token_hash_length
        CHECK (octet_length(token_hash) = 32),
    CONSTRAINT auth_tokens_expiry_order
        CHECK (expires_at > created_at)
);

CREATE INDEX auth_tokens_user_pending_idx
    ON public.auth_tokens (user_id, purpose)
    WHERE consumed_at IS NULL AND revoked_at IS NULL;

CREATE INDEX auth_tokens_expiry_idx
    ON public.auth_tokens (expires_at);
