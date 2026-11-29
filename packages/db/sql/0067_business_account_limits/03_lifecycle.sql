CREATE OR REPLACE FUNCTION public.business_accounts_guard_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  application public.account_applications%ROWTYPE;
  wallet public.wallets%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.limit_profile_id IS NULL THEN
      RAISE EXCEPTION 'Business accounts require a configured limit profile'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.status <> 'opening'
      OR NEW.wallet_id IS NOT NULL
      OR NEW.provider_account_reference IS NOT NULL
      OR NEW.rib_last4 IS NOT NULL
      OR NEW.opening_started_at IS NOT NULL
      OR NEW.activated_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New business accounts must start as unsent openings'
        USING ERRCODE = '23514';
    END IF;

    -- Only a partner-approved application can initiate an opening.
    SELECT * INTO application
    FROM public.account_applications
    WHERE id = NEW.application_id
      AND merchant_id = NEW.merchant_id
    FOR SHARE;

    IF NOT FOUND OR application.status <> 'approved' THEN
      RAISE EXCEPTION 'Business accounts require an approved application'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
    NEW.updated_at := NEW.created_at;
    RETURN NEW;
  END IF;

  -- Backfill an existing account without changing its lifecycle or timestamps.
  IF OLD.limit_profile_id IS NULL
    AND NEW.limit_profile_id IS NOT NULL
    AND (to_jsonb(NEW) - 'limit_profile_id')
      IS NOT DISTINCT FROM (to_jsonb(OLD) - 'limit_profile_id')
  THEN
    RETURN NEW;
  END IF;

  IF NEW.limit_profile_id IS DISTINCT FROM OLD.limit_profile_id THEN
    RAISE EXCEPTION 'Business account limit profile is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF ROW(
    NEW.id, NEW.merchant_id, NEW.application_id, NEW.payment_provider_id,
    NEW.currency, NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id, OLD.merchant_id, OLD.application_id, OLD.payment_provider_id,
    OLD.currency, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Business account identity is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status IN ('active', 'failed') THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Completed business account openings are immutable'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
    AND NEW.status NOT IN ('active', 'failed')
  THEN
    RAISE EXCEPTION 'Invalid business account status transition'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());

  IF NEW.opening_started_at IS DISTINCT FROM OLD.opening_started_at THEN
    IF OLD.opening_started_at IS NOT NULL
      OR NEW.opening_started_at IS NULL
      OR NEW.status <> 'opening'
    THEN
      RAISE EXCEPTION 'Business account opening can only be claimed once'
        USING ERRCODE = '23514';
    END IF;
    NEW.opening_started_at := NEW.updated_at;
  END IF;

  IF OLD.provider_account_reference IS NOT NULL
    AND NEW.provider_account_reference IS DISTINCT FROM OLD.provider_account_reference
  THEN
    RAISE EXCEPTION 'Business account provider reference is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.provider_account_reference IS NOT NULL
    AND OLD.opening_started_at IS NULL
  THEN
    RAISE EXCEPTION 'Business account provider results require a prior opening claim'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'active' THEN
    IF OLD.opening_started_at IS NULL THEN
      RAISE EXCEPTION 'Business account activation requires a recorded provider outcome'
        USING ERRCODE = '23514';
    END IF;

    SELECT * INTO wallet
    FROM public.wallets
    WHERE id = NEW.wallet_id
      AND merchant_id = NEW.merchant_id
    FOR SHARE;

    IF NOT FOUND OR wallet.status <> 'active' THEN
      RAISE EXCEPTION 'An active Main account requires an active wallet'
        USING ERRCODE = '23514';
    END IF;

    NEW.activated_at := NEW.updated_at;
  ELSIF NEW.activated_at IS DISTINCT FROM OLD.activated_at THEN
    RAISE EXCEPTION 'Business account activation time requires activation'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;
