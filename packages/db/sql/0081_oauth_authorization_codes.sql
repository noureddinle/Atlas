ALTER TABLE public.oauth_grants
  ADD CONSTRAINT oauth_grants_client_id_key UNIQUE (client_id, id);

CREATE TABLE public.oauth_authorization_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL,
  grant_id UUID NOT NULL,
  redirect_uri TEXT COLLATE "C" NOT NULL,
  resource TEXT COLLATE "C" NOT NULL,
  code_hash BYTEA NOT NULL UNIQUE,
  pkce_s256 BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,

  CONSTRAINT oauth_authorization_codes_grant_fk
    FOREIGN KEY (client_id, grant_id)
    REFERENCES public.oauth_grants (client_id, id)
    ON DELETE CASCADE,

  CONSTRAINT oauth_authorization_codes_redirect_fk
    FOREIGN KEY (client_id, redirect_uri)
    REFERENCES public.oauth_client_redirect_uris (client_id, redirect_uri)
    ON DELETE CASCADE,

  CONSTRAINT oauth_authorization_codes_resource_check CHECK (
    octet_length(resource) BETWEEN 1 AND 2048
    AND resource !~ '[[:space:][:cntrl:]#]'
  ),

  CONSTRAINT oauth_authorization_codes_hashes_check CHECK (
    octet_length(code_hash) = 32 AND octet_length(pkce_s256) = 32
  ),

  CONSTRAINT oauth_authorization_codes_timestamps_check CHECK (
    isfinite(created_at)
    AND expires_at > created_at
    AND expires_at <= created_at + INTERVAL '5 minutes'
    AND (consumed_at IS NULL OR (consumed_at >= created_at AND consumed_at < expires_at))
  )
);

CREATE INDEX oauth_authorization_codes_grant_idx
  ON public.oauth_authorization_codes (client_id, grant_id);

CREATE INDEX oauth_authorization_codes_expiry_idx
  ON public.oauth_authorization_codes (expires_at);