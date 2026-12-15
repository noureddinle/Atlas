CREATE TABLE public.oauth_clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  disabled_at TIMESTAMPTZ,

  CONSTRAINT oauth_clients_name_check CHECK (
    char_length(name) BETWEEN 1 AND 120
    AND name = btrim(name)
    AND name !~ '[[:cntrl:]]'
  ),
  CONSTRAINT oauth_clients_timestamps_check CHECK (
    isfinite(created_at)
    AND (disabled_at IS NULL OR (isfinite(disabled_at) AND disabled_at >= created_at))
  )
);

CREATE TABLE public.oauth_client_redirect_uris (
  client_id UUID NOT NULL REFERENCES public.oauth_clients(id) ON DELETE CASCADE,
  redirect_uri TEXT COLLATE "C" NOT NULL,

  PRIMARY KEY (client_id, redirect_uri),
  CONSTRAINT oauth_client_redirect_uris_format_check CHECK (
    octet_length(redirect_uri) BETWEEN 1 AND 2048
    AND redirect_uri !~ '[[:space:][:cntrl:]#*]'
    AND (
      redirect_uri ~ '^https://[^/?@]+([/?]|$)'
      OR redirect_uri ~ '^http://(127[.]0[.]0[.]1|\[::1\]|localhost)(:[0-9]+)?([/?]|$)'
    )
  )
);