-- Provider provenance is independent of payment test/live mode.
-- Preserve applied migrations, encrypted links and immutable policy snapshots.
LOCK TABLE public.verification_cases, public.kyb_decisions
  IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.kyb_decisions
  DROP CONSTRAINT kyb_decisions_verification_scope_fk,
  DROP CONSTRAINT kyb_decisions_policy_check;

ALTER TABLE public.verification_cases
  RENAME COLUMN mode TO provider_environment;

ALTER TABLE public.kyb_decisions
  RENAME COLUMN mode TO provider_environment;

ALTER TABLE public.verification_cases
  ALTER COLUMN provider_environment TYPE TEXT
  USING CASE provider_environment::text
    WHEN 'test' THEN 'sandbox'
    WHEN 'live' THEN 'production'
  END,
  ADD CONSTRAINT verification_cases_environment_check
    CHECK (provider_environment IN ('sandbox', 'production'));

ALTER TABLE public.kyb_decisions
  ALTER COLUMN provider_environment TYPE TEXT
  USING CASE provider_environment::text
    WHEN 'test' THEN 'sandbox'
    WHEN 'live' THEN 'production'
  END,
  ADD CONSTRAINT kyb_decisions_environment_check
    CHECK (provider_environment IN ('sandbox', 'production')),
  ADD CONSTRAINT kyb_decisions_verification_scope_fk
    FOREIGN KEY (verification_id, merchant_id, provider_environment, kind)
    REFERENCES public.verification_cases (id, merchant_id, provider_environment, kind)
    ON DELETE RESTRICT,
  ADD CONSTRAINT kyb_decisions_policy_check CHECK (
    jsonb_typeof(policy_snapshot) = 'object'
    AND (
      (policy_snapshot ->> 'policyVersion')
      IS NOT DISTINCT FROM policy_version
    )
    AND (
      CASE
        WHEN policy_snapshot ? 'providerEnvironment' THEN
          CASE WHEN NOT (policy_snapshot ? 'mode')
            THEN policy_snapshot ->> 'providerEnvironment'
          END
        ELSE
          -- Historical snapshots and their generated hashes remain unchanged.
          CASE policy_snapshot ->> 'mode'
            WHEN 'test' THEN 'sandbox'
            WHEN 'live' THEN 'production'
          END
      END
    ) IS NOT DISTINCT FROM provider_environment
  );

ALTER INDEX public.verification_cases_merchant_mode_idx
  RENAME TO verification_cases_merchant_environment_idx;

CREATE OR REPLACE FUNCTION public.verification_cases_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF ROW(
    NEW.id,
    NEW.sequence_number,
    NEW.merchant_id,
    NEW.provider_environment,
    NEW.kind,
    NEW.provider_code,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.sequence_number,
    OLD.merchant_id,
    OLD.provider_environment,
    OLD.kind,
    OLD.provider_code,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Verification case identity and scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.version IS DISTINCT FROM OLD.version THEN
    RAISE EXCEPTION 'Verification case version is managed by the database'
      USING ERRCODE = '23514';
  END IF;

  NEW.version := OLD.version + 1;
  NEW.updated_at := statement_timestamp();

  RETURN NEW;
END;
$function$;

COMMENT ON COLUMN public.verification_cases.provider_environment IS
  'Server-configured verification provider environment. Sandbox evidence is not production KYB approval.';

COMMENT ON COLUMN public.kyb_decisions.provider_environment IS
  'Provider provenance bound to the evidence case, independent of payment mode.';

COMMENT ON COLUMN public.verification_cases.hosted_url_encrypted IS
  'Application-encrypted hosted URL. Bind encryption to case, merchant, provider environment and provider. Exclude from default projections.';
