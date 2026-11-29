CREATE FUNCTION public.account_applications_guard_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft'
      OR NEW.provider_application_reference IS NOT NULL
      OR NEW.submitted_by IS NOT NULL
      OR NEW.submitted_at IS NOT NULL
      OR NEW.submission_started_at IS NOT NULL
      OR NEW.under_review_at IS NOT NULL
      OR NEW.decided_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New account applications must start as drafts'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
    NEW.updated_at := NEW.created_at;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id, NEW.merchant_id, NEW.payment_provider_id, NEW.currency,
    NEW.business_type, NEW.legal_name, NEW.registration_number,
    NEW.tax_identifier, NEW.created_by, NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id, OLD.merchant_id, OLD.payment_provider_id, OLD.currency,
    OLD.business_type, OLD.legal_name, OLD.registration_number,
    OLD.tax_identifier, OLD.created_by, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Account application identity is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status IN ('approved', 'rejected') THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Decided account applications are immutable'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status <> 'draft' AND ROW(
    NEW.activity, NEW.address_line, NEW.city, NEW.expected_monthly_volume_minor
  ) IS DISTINCT FROM ROW(
    OLD.activity, OLD.address_line, OLD.city, OLD.expected_monthly_volume_minor
  ) THEN
    RAISE EXCEPTION 'Submitted account application details are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status = 'draft' AND NEW.status = 'submitted') OR
    (OLD.status = 'submitted' AND NEW.status IN ('under_review', 'approved', 'rejected')) OR
    (OLD.status = 'under_review' AND NEW.status IN ('approved', 'rejected'))
  ) THEN
    RAISE EXCEPTION 'Invalid account application status transition'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.submitted_by IS NOT NULL
    AND NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
  THEN
    RAISE EXCEPTION 'Account application submitter is immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());

  IF OLD.status = 'draft' AND NEW.status = 'submitted' THEN
    NEW.submitted_at := NEW.updated_at;
  ELSIF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
    RAISE EXCEPTION 'Account application submission time is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.submission_started_at IS DISTINCT FROM OLD.submission_started_at THEN
    IF OLD.submission_started_at IS NOT NULL
      OR NEW.submission_started_at IS NULL
      OR OLD.status <> 'submitted'
      OR NEW.status <> 'submitted'
    THEN
      RAISE EXCEPTION 'Account application submission can only be claimed once'
        USING ERRCODE = '23514';
    END IF;
    NEW.submission_started_at := NEW.updated_at;
  END IF;

  IF OLD.provider_application_reference IS NOT NULL
    AND NEW.provider_application_reference
      IS DISTINCT FROM OLD.provider_application_reference
  THEN
    RAISE EXCEPTION 'Account application provider reference is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('under_review', 'approved', 'rejected')
    AND OLD.submission_started_at IS NULL
  THEN
    RAISE EXCEPTION 'Account application decisions require a submitted provider request'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'under_review' AND OLD.status <> 'under_review' THEN
    NEW.under_review_at := NEW.updated_at;
  ELSIF NEW.under_review_at IS DISTINCT FROM OLD.under_review_at THEN
    RAISE EXCEPTION 'Account application review time is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('approved', 'rejected') THEN
    NEW.decided_at := NEW.updated_at;
  ELSIF NEW.decided_at IS DISTINCT FROM OLD.decided_at THEN
    RAISE EXCEPTION 'Account application decision time requires a decision'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER account_applications_guard_lifecycle
BEFORE INSERT OR UPDATE ON public.account_applications
FOR EACH ROW
EXECUTE FUNCTION public.account_applications_guard_lifecycle();

CREATE FUNCTION public.business_onboarding_reject_removal()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Business onboarding history cannot be removed'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER account_applications_no_delete
BEFORE DELETE ON public.account_applications
FOR EACH ROW
EXECUTE FUNCTION public.business_onboarding_reject_removal();

CREATE TRIGGER account_applications_no_truncate
BEFORE TRUNCATE ON public.account_applications
FOR EACH STATEMENT
EXECUTE FUNCTION public.business_onboarding_reject_removal();
