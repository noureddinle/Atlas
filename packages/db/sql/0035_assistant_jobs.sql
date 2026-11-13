CREATE TABLE public.assistant_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE RESTRICT,
  mode public.env_mode NOT NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  -- Keep the original identity after session pruning; execution requires it to remain active.
  session_id UUID NOT NULL,
  request_encrypted TEXT NOT NULL,
  result_encrypted TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  failure_code TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  lease_token UUID,
  lease_expires_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  CONSTRAINT assistant_jobs_failure_code CHECK (
    failure_code IN ('access_denied', 'assistant_unavailable', 'internal_error')
  ),
  CONSTRAINT assistant_jobs_state CHECK (
    (status = 'queued' AND started_at IS NULL AND completed_at IS NULL
      AND result_encrypted IS NULL AND failure_code IS NULL
      AND lease_token IS NULL AND lease_expires_at IS NULL)
    OR (status = 'running' AND started_at IS NOT NULL AND completed_at IS NULL
      AND result_encrypted IS NULL AND failure_code IS NULL
      AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)
    OR (status = 'succeeded' AND started_at IS NOT NULL AND completed_at IS NOT NULL
      AND result_encrypted IS NOT NULL AND failure_code IS NULL
      AND lease_token IS NULL AND lease_expires_at IS NULL)
    OR (status = 'failed' AND completed_at IS NOT NULL
      AND result_encrypted IS NULL AND failure_code IS NOT NULL
      AND lease_token IS NULL AND lease_expires_at IS NULL)
  )
);

CREATE INDEX assistant_jobs_owner ON public.assistant_jobs (merchant_id, mode, user_id, id);
CREATE INDEX assistant_jobs_recovery ON public.assistant_jobs (created_at, id)
  WHERE status IN ('queued', 'running');
CREATE INDEX assistant_jobs_retention ON public.assistant_jobs (completed_at, id)
  WHERE status IN ('succeeded', 'failed');

COMMENT ON TABLE public.assistant_jobs IS
  'Private user-requested assistant work. Request/result are encrypted; queue payloads contain IDs only.';
