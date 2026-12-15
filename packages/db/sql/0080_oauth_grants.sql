CREATE TABLE public.oauth_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.oauth_clients(id) ON DELETE RESTRICT,
  merchant_id UUID NOT NULL,
  user_id UUID NOT NULL,
  scopes TEXT[] NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  revoked_at TIMESTAMPTZ,

  CONSTRAINT oauth_grants_member_fk
    FOREIGN KEY (merchant_id, user_id)
    REFERENCES public.merchant_members (merchant_id, user_id)
    ON DELETE CASCADE,

  CONSTRAINT oauth_grants_scopes_check CHECK (
    scopes = ARRAY['accounts:read']::TEXT[]
  ),

  CONSTRAINT oauth_grants_timestamps_check CHECK (
    isfinite(created_at)
    AND (revoked_at IS NULL OR (isfinite(revoked_at) AND revoked_at >= created_at))
  )
);

CREATE UNIQUE INDEX oauth_grants_active_idx
  ON public.oauth_grants (client_id, merchant_id, user_id)
  WHERE revoked_at IS NULL;

CREATE INDEX oauth_grants_member_idx
  ON public.oauth_grants (merchant_id, user_id);