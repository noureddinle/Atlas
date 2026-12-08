CREATE TABLE public.money_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE RESTRICT,
  definition JSONB NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT money_rules_scope_key UNIQUE (id, merchant_id),
  CONSTRAINT money_rules_definition_object CHECK (jsonb_typeof(definition) = 'object'),
  CONSTRAINT money_rules_timestamps_check CHECK (
    isfinite(created_at) AND isfinite(updated_at) AND updated_at >= created_at
  )
);

CREATE INDEX money_rules_enabled_trigger_idx
  ON public.money_rules (merchant_id, (definition #>> '{trigger,type}'))
  WHERE enabled;