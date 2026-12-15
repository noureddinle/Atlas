CREATE TABLE public.oauth_access_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL,
  grant_id UUID NOT NULL,
  resource TEXT COLLATE "C" NOT NULL,
  token_hash BYTEA NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,

  CONSTRAINT oauth_access_tokens_grant_fk
    FOREIGN KEY (client_id, grant_id)
    REFERENCES public.oauth_grants (client_id, id)
    ON DELETE CASCADE,

  CONSTRAINT oauth_access_tokens_resource_check CHECK (
    octet_length(resource) BETWEEN 1 AND 2048
    AND resource !~ '[[:space:][:cntrl:]#]'
  ),

  CONSTRAINT oauth_access_tokens_hash_check CHECK (octet_length(token_hash) = 32),

  CONSTRAINT oauth_access_tokens_timestamps_check CHECK (
    isfinite(created_at)
    AND expires_at > created_at
    AND expires_at <= created_at + INTERVAL '1 hour'
  )
);

CREATE INDEX oauth_access_tokens_grant_idx
  ON public.oauth_access_tokens (client_id, grant_id);

CREATE INDEX oauth_access_tokens_expiry_idx
  ON public.oauth_access_tokens (expires_at);

CREATE TABLE public.oauth_refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL,
  grant_id UUID NOT NULL,
  resource TEXT COLLATE "C" NOT NULL,
  token_hash BYTEA NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,

  CONSTRAINT oauth_refresh_tokens_grant_fk
    FOREIGN KEY (client_id, grant_id)
    REFERENCES public.oauth_grants (client_id, id)
    ON DELETE CASCADE,

  CONSTRAINT oauth_refresh_tokens_resource_check CHECK (
    octet_length(resource) BETWEEN 1 AND 2048
    AND resource !~ '[[:space:][:cntrl:]#]'
  ),

  CONSTRAINT oauth_refresh_tokens_hash_check CHECK (octet_length(token_hash) = 32),

  CONSTRAINT oauth_refresh_tokens_timestamps_check CHECK (
    isfinite(created_at)
    AND expires_at > created_at
    AND expires_at <= created_at + INTERVAL '30 days'
    AND (consumed_at IS NULL OR (consumed_at >= created_at AND consumed_at < expires_at))
  )
);

CREATE INDEX oauth_refresh_tokens_grant_idx
  ON public.oauth_refresh_tokens (client_id, grant_id);

CREATE INDEX oauth_refresh_tokens_expiry_idx
  ON public.oauth_refresh_tokens (expires_at);

COMMENT ON COLUMN public.oauth_refresh_tokens.consumed_at IS
  'Set when the token is rotated. Presenting a consumed token again must revoke its grant.';