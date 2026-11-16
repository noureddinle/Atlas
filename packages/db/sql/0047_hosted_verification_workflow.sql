LOCK TABLE public.verification_cases IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.kyb_decisions
  ADD COLUMN merchant_fixable_reasons JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(merchant_fixable_reasons) = 'array');

ALTER TABLE public.verification_cases
  ADD COLUMN subject_user_id UUID REFERENCES public.users(id) ON DELETE RESTRICT,
  ADD COLUMN provider_status TEXT,
  ADD COLUMN link_request_id UUID,
  ADD COLUMN link_completed_request_id UUID,
  DROP CONSTRAINT verification_cases_status_check,
  ADD CONSTRAINT verification_cases_status_check CHECK (
    status IN ('pending', 'in_review', 'completed', 'verified', 'rejected', 'expired')
  ),
  ADD CONSTRAINT verification_cases_kind_status_check CHECK (
    (kind = 'kyb' AND status <> 'verified') OR (kind = 'kyc' AND status <> 'completed')
  ) NOT VALID,
  ADD CONSTRAINT verification_cases_subject_check CHECK (
    kind = 'kyc' OR subject_user_id IS NULL
  ),
  ADD CONSTRAINT verification_cases_provider_status_check CHECK (
    provider_status IS NULL OR provider_status ~ '^[A-Za-z0-9_-]{1,64}$'
  );

-- Legacy unbound KYC rows remain history and cannot be submitted by this workflow.
-- All new personal cases must identify their subject.
CREATE FUNCTION public.verification_cases_bind_subject()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.kind = 'kyc' AND NEW.subject_user_id IS NULL THEN
    RAISE EXCEPTION 'Personal verification requires a subject' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.subject_user_id IS DISTINCT FROM OLD.subject_user_id THEN
    RAISE EXCEPTION 'Verification subject is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER verification_cases_bind_subject
BEFORE INSERT OR UPDATE ON public.verification_cases
FOR EACH ROW EXECUTE FUNCTION public.verification_cases_bind_subject();

CREATE TABLE public.verification_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_id UUID NOT NULL,
  merchant_id UUID NOT NULL,
  provider_environment TEXT NOT NULL,
  kind TEXT NOT NULL,
  provider_code TEXT NOT NULL,
  event_id TEXT NOT NULL CHECK (length(event_id) BETWEEN 1 AND 255),
  payload_hash TEXT NOT NULL CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
  received_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  processed_at TIMESTAMPTZ,
  UNIQUE (provider_code, provider_environment, event_id),
  FOREIGN KEY (verification_id, merchant_id, provider_environment, kind)
    REFERENCES public.verification_cases (id, merchant_id, provider_environment, kind)
    ON DELETE RESTRICT
);
CREATE INDEX verification_webhook_events_pending_idx
  ON public.verification_webhook_events (received_at, id) WHERE processed_at IS NULL;
COMMENT ON TABLE public.verification_webhook_events IS
  'Verified notification inbox. Stores scoped references and a body fingerprint, never raw identity data.';
