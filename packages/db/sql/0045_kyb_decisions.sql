CREATE TABLE public.kyb_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence_number BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,

  verification_id UUID NOT NULL,
  merchant_id UUID NOT NULL,
  mode public.env_mode NOT NULL,
  kind TEXT NOT NULL DEFAULT 'kyb',

  -- Case version evaluated by the worker.
  source_version INTEGER NOT NULL,

  decision TEXT NOT NULL,
  reasons JSONB NOT NULL,
  facts_snapshot JSONB NOT NULL,

  ruleset_version TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  policy_snapshot JSONB NOT NULL,

  policy_hash TEXT GENERATED ALWAYS AS (
    encode(digest(policy_snapshot::text, 'sha256'), 'hex')
  ) STORED,

  -- 'system' or the UUID of an authorized platform reviewer.
  decided_by TEXT NOT NULL DEFAULT 'system',
  note TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT kyb_decisions_verification_scope_fk
    FOREIGN KEY (verification_id, merchant_id, mode, kind)
    REFERENCES public.verification_cases (id, merchant_id, mode, kind)
    ON DELETE RESTRICT,

  CONSTRAINT kyb_decisions_scope_key
    UNIQUE (id, verification_id, merchant_id, mode),

  CONSTRAINT kyb_decisions_kind_check
    CHECK (kind = 'kyb'),

  CONSTRAINT kyb_decisions_source_version_check
    CHECK (source_version >= 0),

  CONSTRAINT kyb_decisions_decision_check
    CHECK (decision IN ('approved', 'rejected', 'action_required')),

  CONSTRAINT kyb_decisions_reasons_check
    CHECK (
      jsonb_typeof(reasons) = 'array'
      AND (
        (decision = 'approved' AND reasons = '[]'::jsonb)
        OR (
          decision IN ('rejected', 'action_required')
          AND reasons <> '[]'::jsonb
        )
      )
    ),

  CONSTRAINT kyb_decisions_facts_check
    CHECK (jsonb_typeof(facts_snapshot) = 'object'),

  CONSTRAINT kyb_decisions_policy_check
    CHECK (
      jsonb_typeof(policy_snapshot) = 'object'
      AND (
        (policy_snapshot ->> 'policyVersion')
        IS NOT DISTINCT FROM policy_version
      )
      AND (
        (policy_snapshot ->> 'mode')
        IS NOT DISTINCT FROM mode::text
      )
    ),

  CONSTRAINT kyb_decisions_versions_check
    CHECK (
      length(btrim(ruleset_version)) BETWEEN 1 AND 128
      AND length(btrim(policy_version)) BETWEEN 1 AND 128
    ),

  CONSTRAINT kyb_decisions_actor_check
    CHECK (
      (decided_by = 'system' AND note IS NULL)
      OR (
        decided_by ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND note IS NOT NULL
        AND length(btrim(note)) BETWEEN 1 AND 2000
      )
    )
);

-- One automatic evaluation per case version, ruleset and exact policy.
CREATE UNIQUE INDEX kyb_decisions_system_evaluation_key
  ON public.kyb_decisions (
    verification_id,
    source_version,
    ruleset_version,
    policy_hash
  )
  WHERE decided_by = 'system';

CREATE INDEX kyb_decisions_history_idx
  ON public.kyb_decisions (
    merchant_id,
    mode,
    sequence_number DESC
  );

CREATE INDEX kyb_decisions_verification_history_idx
  ON public.kyb_decisions (
    verification_id,
    sequence_number DESC
  );

CREATE FUNCTION public.kyb_decisions_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'KYB decisions are append-only'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER kyb_decisions_no_update_delete
BEFORE UPDATE OR DELETE ON public.kyb_decisions
FOR EACH ROW
EXECUTE FUNCTION public.kyb_decisions_reject_mutation();

CREATE TRIGGER kyb_decisions_no_truncate
BEFORE TRUNCATE ON public.kyb_decisions
FOR EACH STATEMENT
EXECUTE FUNCTION public.kyb_decisions_reject_mutation();

COMMENT ON TABLE public.kyb_decisions IS
  'Private KYB evaluation history. Current-state application requires case/version checks in the owning transaction.';

COMMENT ON COLUMN public.kyb_decisions.facts_snapshot IS
  'Validated, normalized KYB facts. Never store raw provider payloads or documents.';