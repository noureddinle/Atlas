CREATE TABLE public.recipient_confirmation_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL,
  recipient_id UUID NOT NULL,
  user_id UUID NOT NULL
    REFERENCES public.users(id) ON DELETE RESTRICT,

  token_hash BYTEA NOT NULL UNIQUE,
  recipient_hash BYTEA NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,

  CONSTRAINT recipient_challenges_recipient_fk
    FOREIGN KEY (recipient_id, merchant_id)
    REFERENCES public.accounts(id, merchant_id)
    ON DELETE RESTRICT,

  CONSTRAINT recipient_challenges_confirmation_key
    UNIQUE (id, recipient_id, merchant_id, user_id, consumed_at),

  CONSTRAINT recipient_challenges_token_hash_check CHECK (
    octet_length(token_hash) = 32
  ),

  CONSTRAINT recipient_challenges_recipient_hash_check CHECK (
    octet_length(recipient_hash) = 32
  ),

  CONSTRAINT recipient_challenges_expiry_check CHECK (
    isfinite(created_at)
    AND isfinite(expires_at)
    AND expires_at > created_at
  ),

  CONSTRAINT recipient_challenges_revocation_check CHECK (
    revoked_at IS NULL OR (
      isfinite(revoked_at)
      AND revoked_at >= created_at
    )
  ),

  CONSTRAINT recipient_challenges_consumption_check CHECK (
    consumed_at IS NULL
    OR (
      isfinite(consumed_at)
      AND consumed_at >= created_at
      AND consumed_at < expires_at
      AND revoked_at IS NULL
    )
  )
);

CREATE UNIQUE INDEX recipient_challenges_one_open_idx
  ON public.recipient_confirmation_challenges (
    merchant_id,
    recipient_id,
    user_id
  )
  WHERE consumed_at IS NULL AND revoked_at IS NULL;

CREATE INDEX recipient_challenges_open_recipient_idx
  ON public.recipient_confirmation_challenges (merchant_id, recipient_id)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;

COMMENT ON TABLE public.recipient_confirmation_challenges IS
  'Single-use recipient approval issued to one owner or admin session; this is explicit user approval, not a second authentication factor.';

COMMENT ON COLUMN public.recipient_confirmation_challenges.token_hash IS
  '32-byte SHA-256 digest of a high-entropy challenge token; never store the raw token.';

COMMENT ON COLUMN public.recipient_confirmation_challenges.recipient_hash IS
  'SHA-256 fingerprint binding the challenge to the current recipient details and encrypted destination.';
