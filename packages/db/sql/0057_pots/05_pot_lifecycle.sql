CREATE FUNCTION public.pots_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'opening'
      OR NEW.provider_pot_reference IS NOT NULL
      OR NEW.opening_started_at IS NOT NULL
      OR NEW.closed_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New pots must start with an unsent opening request'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
    NEW.updated_at := NEW.created_at;

    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id,
    NEW.merchant_id,
    NEW.wallet_id,
    NEW.payment_provider_id,
    NEW.ledger_account_id,
    NEW.currency,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.merchant_id,
    OLD.wallet_id,
    OLD.payment_provider_id,
    OLD.ledger_account_id,
    OLD.currency,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Pot identity, ownership and ledger account are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'closed' THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Closed pots are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status = 'opening' AND NEW.status IN ('active', 'failed')) OR
    (OLD.status IN ('active', 'failed') AND NEW.status = 'closed')
  ) THEN
    RAISE EXCEPTION 'Invalid pot status transition'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    statement_timestamp()
  );

  IF NEW.opening_started_at IS DISTINCT FROM OLD.opening_started_at THEN
    IF OLD.opening_started_at IS NOT NULL
      OR NEW.opening_started_at IS NULL
      OR OLD.status <> 'opening'
      OR NEW.status <> 'opening'
    THEN
      RAISE EXCEPTION 'Pot opening can only be claimed once'
        USING ERRCODE = '23514';
    END IF;

    NEW.opening_started_at := NEW.updated_at;
  END IF;

  IF OLD.provider_pot_reference IS NOT NULL
    AND NEW.provider_pot_reference IS DISTINCT FROM OLD.provider_pot_reference
  THEN
    RAISE EXCEPTION 'Pot provider reference is immutable once recorded'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_pot_reference IS NULL
    AND NEW.provider_pot_reference IS NOT NULL
    AND (
      OLD.status <> 'opening' OR
      OLD.opening_started_at IS NULL
    )
  THEN
    RAISE EXCEPTION 'Pot provider results require a prior opening claim'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'active' AND OLD.opening_started_at IS NULL THEN
    RAISE EXCEPTION 'Pot activation requires a prior opening claim'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'closed' THEN
    NEW.closed_at := NEW.updated_at;
  ELSIF NEW.closed_at IS DISTINCT FROM OLD.closed_at THEN
    RAISE EXCEPTION 'Pot closure timestamp must match its status'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER pots_preserve_identity
BEFORE INSERT OR UPDATE ON public.pots
FOR EACH ROW
EXECUTE FUNCTION public.pots_preserve_identity();

CREATE FUNCTION public.pots_reject_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Pots must be closed instead of deleted'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER pots_no_delete
BEFORE DELETE ON public.pots
FOR EACH ROW
EXECUTE FUNCTION public.pots_reject_delete();

CREATE TRIGGER pots_no_truncate
BEFORE TRUNCATE ON public.pots
FOR EACH STATEMENT
EXECUTE FUNCTION public.pots_reject_delete();