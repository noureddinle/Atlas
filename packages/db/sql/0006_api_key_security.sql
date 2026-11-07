-- Apply transactionally through the migration runner.
-- Existing keys retain their hashes/revocation state and receive no permissions.

CREATE TYPE public.api_key_permission AS ENUM (
    'payments:read',
    'payments:write',
    'payment_links:read',
    'payment_links:write',
    'checkout:read',
    'checkout:write',
    'refunds:read',
    'refunds:write',
    'wallets:read',
    'payouts:read',
    'payouts:write',
    'webhooks:read',
    'webhooks:write'
);

ALTER TABLE public.api_keys
    ADD COLUMN label TEXT NOT NULL DEFAULT 'API key',
    ADD COLUMN permissions public.api_key_permission[] NOT NULL
        DEFAULT ARRAY[]::public.api_key_permission[],
    ADD COLUMN expires_at TIMESTAMPTZ,

    ADD CONSTRAINT api_keys_label_present
        CHECK (length(btrim(label)) > 0),
    ADD CONSTRAINT api_keys_permissions_no_null_elements
        CHECK (array_position(permissions, NULL) IS NULL),
    ADD CONSTRAINT api_keys_expiry_after_creation
        CHECK (expires_at IS NULL OR expires_at > created_at),
    ADD CONSTRAINT api_keys_granted_permissions_require_expiry
        CHECK (cardinality(permissions) = 0 OR expires_at IS NOT NULL);

CREATE INDEX api_keys_merchant_mode_created_idx
    ON public.api_keys (merchant_id, mode, created_at DESC, id DESC);

CREATE INDEX api_keys_unrevoked_expiry_idx
    ON public.api_keys (expires_at)
    WHERE revoked_at IS NULL AND expires_at IS NOT NULL;

COMMENT ON COLUMN public.api_keys.permissions IS
    'Explicit permissions. Empty means no access; write does not implicitly grant read.';
COMMENT ON COLUMN public.api_keys.expires_at IS
    'Required for granted permissions. Authentication must reject expired, revoked or unscoped keys.';
