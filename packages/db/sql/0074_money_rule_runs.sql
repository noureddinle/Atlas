CREATE TABLE public.money_rule_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL,
  rule_id UUID NOT NULL,
  source_event_id UUID NOT NULL,
  definition JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  result JSONB,
  skip_reason TEXT,
  failure_code TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT money_rule_runs_scope_fk
    FOREIGN KEY (rule_id, merchant_id)
    REFERENCES public.money_rules (id, merchant_id)
    ON DELETE RESTRICT,
  CONSTRAINT money_rule_runs_rule_source_key UNIQUE (rule_id, source_event_id),
  CONSTRAINT money_rule_runs_definition_object CHECK (jsonb_typeof(definition) = 'object'),
  CONSTRAINT money_rule_runs_result_object CHECK (
    result IS NULL OR jsonb_typeof(result) = 'object'
  ),
  CONSTRAINT money_rule_runs_status_check CHECK (
    status IN ('queued', 'running', 'succeeded', 'skipped', 'failed')
  ),
  CONSTRAINT money_rule_runs_state_check CHECK (
    (status <> 'queued' OR started_at IS NULL)
    AND (status NOT IN ('running', 'succeeded') OR started_at IS NOT NULL)
    AND ((completed_at IS NOT NULL) = (status IN ('succeeded', 'skipped', 'failed')))
    AND ((result IS NOT NULL) = (status = 'succeeded'))
    AND ((skip_reason IS NOT NULL) = (status = 'skipped'))
    AND ((failure_code IS NOT NULL) = (status = 'failed'))
  ),
  CONSTRAINT money_rule_runs_timestamps_check CHECK (
    isfinite(created_at) AND isfinite(updated_at) AND updated_at >= created_at
    AND (started_at IS NULL OR started_at BETWEEN created_at AND updated_at)
    AND (
      completed_at IS NULL OR
      completed_at BETWEEN COALESCE(started_at, created_at) AND updated_at
    )
  )
);