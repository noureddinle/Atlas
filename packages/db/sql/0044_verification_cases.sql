CREATE TABLE public.verification_cases (
  -- Use this opaque ID as the provider's refId.
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence_number BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,

  merchant_id UUID NOT NULL
    REFERENCES public.merchants(id) ON DELETE RESTRICT,
  mode public.env_mode NOT NULL,
  kind TEXT NOT NULL,
  provider_code TEXT NOT NULL,

  -- Completion means evidence is available, not merchant approval.
  status TEXT NOT NULL DEFAULT 'pending',
  version INTEGER NOT NULL DEFAULT 0,

  dispatch_started_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  last_synced_at TIMESTAMPTZ,

  hosted_url_encrypted TEXT,
  hosted_url_expires_at TIMESTAMPTZ,

  lease_token UUID,
  lease_expires_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT verification_cases_scope_key
    UNIQUE (id, merchant_id, mode, kind),

  CONSTRAINT verification_cases_kind_check
    CHECK (kind IN ('kyb', 'kyc')),

  CONSTRAINT verification_cases_provider_check
    CHECK (provider_code ~ '^[a-z][a-z0-9_]{0,63}$'),

  CONSTRAINT verification_cases_status_check
    CHECK (status IN ('pending', 'completed', 'rejected', 'expired')),

  CONSTRAINT verification_cases_version_check
    CHECK (version >= 0),

  CONSTRAINT verification_cases_submission_check
    CHECK (
      submitted_at IS NULL
      OR dispatch_started_at IS NOT NULL
    ),

  CONSTRAINT verification_cases_hosted_url_check
    CHECK (
      (hosted_url_encrypted IS NULL) = (hosted_url_expires_at IS NULL)
      AND (
        hosted_url_encrypted IS NULL
        OR octet_length(hosted_url_encrypted) BETWEEN 1 AND 524288
      )
    ),

  CONSTRAINT verification_cases_lease_check
    CHECK (
      (lease_token IS NULL) = (lease_expires_at IS NULL)
    )
);

CREATE INDEX verification_cases_merchant_mode_idx
  ON public.verification_cases (
    merchant_id,
    mode,
    kind,
    sequence_number DESC
  );

CREATE INDEX verification_cases_pending_idx
  ON public.verification_cases (updated_at, id)
  WHERE status = 'pending';

CREATE FUNCTION public.verification_cases_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF ROW(
    NEW.id,
    NEW.sequence_number,
    NEW.merchant_id,
    NEW.mode,
    NEW.kind,
    NEW.provider_code,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.sequence_number,
    OLD.merchant_id,
    OLD.mode,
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

CREATE TRIGGER verification_cases_preserve_identity
BEFORE UPDATE ON public.verification_cases
FOR EACH ROW
EXECUTE FUNCTION public.verification_cases_preserve_identity();

CREATE FUNCTION public.verification_cases_reject_removal()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Verification case history cannot be removed'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER verification_cases_no_delete
BEFORE DELETE ON public.verification_cases
FOR EACH ROW
EXECUTE FUNCTION public.verification_cases_reject_removal();

CREATE TRIGGER verification_cases_no_truncate
BEFORE TRUNCATE ON public.verification_cases
FOR EACH STATEMENT
EXECUTE FUNCTION public.verification_cases_reject_removal();

COMMENT ON COLUMN public.verification_cases.hosted_url_encrypted IS
  'Application-encrypted hosted URL. Bind encryption to case, merchant, mode and provider. Exclude from default projections.';