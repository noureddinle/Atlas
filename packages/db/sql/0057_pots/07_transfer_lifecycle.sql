CREATE FUNCTION public.pot_transfers_preserve_intent()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending'
      OR NEW.provider_transfer_reference IS NOT NULL
      OR NEW.completion_transaction_id IS NOT NULL
      OR NEW.failure_code IS NOT NULL
      OR NEW.started_at IS NOT NULL
      OR NEW.completed_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New pot transfers must start as unsent requests'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
    NEW.updated_at := NEW.created_at;

    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id,
    NEW.merchant_id,
    NEW.pot_id,
    NEW.wallet_id,
    NEW.payment_provider_id,
    NEW.currency,
    NEW.direction,
    NEW.amount_minor,
    NEW.idempotency_key,
    NEW.request_hash,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.merchant_id,
    OLD.pot_id,
    OLD.wallet_id,
    OLD.payment_provider_id,
    OLD.currency,
    OLD.direction,
    OLD.amount_minor,
    OLD.idempotency_key,
    OLD.request_hash,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Pot transfer intent and routing are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status IN ('succeeded', 'failed', 'canceled') THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Completed pot transfers are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (
      OLD.status = 'pending' AND
      NEW.status IN ('processing', 'failed', 'canceled')
    ) OR (
      OLD.status = 'processing' AND
      NEW.status IN ('succeeded', 'failed')
    )
  ) THEN
    RAISE EXCEPTION 'Invalid pot transfer status transition'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.reservation_transaction_id IS NOT NULL
    AND NEW.reservation_transaction_id
      IS DISTINCT FROM OLD.reservation_transaction_id
  THEN
    RAISE EXCEPTION 'Pot transfer reservation is immutable once recorded'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status <> 'pending'
    AND OLD.reservation_transaction_id IS NULL
  THEN
    RAISE EXCEPTION 'Pot transfer processing requires a recorded reservation'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    statement_timestamp()
  );

  IF OLD.status = 'pending' AND NEW.status = 'processing' THEN
    NEW.started_at := NEW.updated_at;
  ELSIF NEW.started_at IS DISTINCT FROM OLD.started_at THEN
    RAISE EXCEPTION 'Pot transfer processing timestamp is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_transfer_reference IS NOT NULL
    AND NEW.provider_transfer_reference
      IS DISTINCT FROM OLD.provider_transfer_reference
  THEN
    RAISE EXCEPTION 'Pot transfer provider reference is immutable once recorded'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_transfer_reference IS NULL
    AND NEW.provider_transfer_reference IS NOT NULL
    AND OLD.status <> 'processing'
  THEN
    RAISE EXCEPTION 'Pot transfer provider results require a prior processing claim'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'failed' AND (
    (
      NEW.started_at IS NULL AND
      NEW.failure_code NOT IN (
        'wallet_not_eligible',
        'pot_not_eligible',
        'limits_exceeded'
      )
    ) OR (
      NEW.started_at IS NOT NULL AND
      NEW.failure_code NOT IN (
        'provider_rejected',
        'transfer_failed'
      )
    )
  ) THEN
    RAISE EXCEPTION 'Pot transfer failure code does not match its processing phase'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('succeeded', 'failed', 'canceled') THEN
    NEW.completed_at := NEW.updated_at;
  ELSIF NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
    RAISE EXCEPTION 'Pot transfer completion timestamp requires a terminal outcome'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER pot_transfers_preserve_intent
BEFORE INSERT OR UPDATE ON public.pot_transfers
FOR EACH ROW
EXECUTE FUNCTION public.pot_transfers_preserve_intent();

CREATE FUNCTION public.pot_transfers_reject_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Pot transfer history cannot be deleted'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER pot_transfers_no_delete
BEFORE DELETE ON public.pot_transfers
FOR EACH ROW
EXECUTE FUNCTION public.pot_transfers_reject_delete();

CREATE TRIGGER pot_transfers_no_truncate
BEFORE TRUNCATE ON public.pot_transfers
FOR EACH STATEMENT
EXECUTE FUNCTION public.pot_transfers_reject_delete();