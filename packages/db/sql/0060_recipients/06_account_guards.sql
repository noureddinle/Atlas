-- The recipient lifecycle guard below supersedes the destination identity guard.
DROP TRIGGER accounts_preserve_identity ON public.accounts;
DROP FUNCTION public.accounts_preserve_identity();

-- Legacy inserts without a display name default to the holder name.
ALTER TABLE public.accounts
  ALTER COLUMN display_name SET DEFAULT '';

CREATE FUNCTION public.accounts_guard_recipient_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  confirmation public.recipient_confirmation_challenges%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.recipient_confirmation_id IS NOT NULL
      OR NEW.recipient_confirmed_at IS NOT NULL
      OR NEW.recipient_confirmed_by IS NOT NULL
      OR NEW.disabled_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New recipients must await confirmation'
        USING ERRCODE = '23514';
    END IF;

    NEW.display_name := COALESCE(
      NULLIF(NEW.display_name, ''),
      NEW.holder_name
    );
    NEW.created_at := clock_timestamp();
    NEW.updated_at := NEW.created_at;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id, NEW.merchant_id, NEW.holder_name,
    NEW.rib_encrypted, NEW.rib_last4, NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id, OLD.merchant_id, OLD.holder_name,
    OLD.rib_encrypted, OLD.rib_last4, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Recipient identity and creation time are immutable'
      USING ERRCODE = '23514';
  END IF;

  -- Compare input fields; recipient_status is generated after this trigger.
  IF ROW(
    NEW.display_name, NEW.bank_name, NEW.verified, NEW.is_default,
    NEW.disabled_at, NEW.recipient_confirmation_id,
    NEW.recipient_confirmed_at, NEW.recipient_confirmed_by
  ) IS NOT DISTINCT FROM ROW(
    OLD.display_name, OLD.bank_name, OLD.verified, OLD.is_default,
    OLD.disabled_at, OLD.recipient_confirmation_id,
    OLD.recipient_confirmed_at, OLD.recipient_confirmed_by
  ) THEN
    NEW.updated_at := OLD.updated_at;
    RETURN NEW;
  END IF;

  IF OLD.disabled_at IS NOT NULL THEN
    RAISE EXCEPTION 'Disabled recipients are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.recipient_confirmation_id IS NOT NULL THEN
    IF ROW(
      NEW.recipient_confirmation_id,
      NEW.recipient_confirmed_at,
      NEW.recipient_confirmed_by
    ) IS DISTINCT FROM ROW(
      OLD.recipient_confirmation_id,
      OLD.recipient_confirmed_at,
      OLD.recipient_confirmed_by
    ) THEN
      RAISE EXCEPTION 'Recipient confirmation is immutable'
        USING ERRCODE = '23514';
    END IF;

    IF public.recipient_confirmation_hash(NEW) IS DISTINCT FROM
      public.recipient_confirmation_hash(OLD)
    THEN
      RAISE EXCEPTION 'Confirmed recipient details are immutable'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.recipient_confirmation_id IS NOT NULL THEN
    IF NEW.disabled_at IS NOT NULL THEN
      RAISE EXCEPTION 'A disabled recipient cannot be confirmed'
        USING ERRCODE = '23514';
    END IF;

    SELECT * INTO confirmation
    FROM public.recipient_confirmation_challenges AS c
    WHERE c.id = NEW.recipient_confirmation_id
      AND c.recipient_id = OLD.id
      AND c.merchant_id = OLD.merchant_id
      AND c.consumed_at IS NOT NULL
      AND c.revoked_at IS NULL
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Recipient confirmation requires its consumed challenge'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.recipient_confirmed_by IS NOT NULL
      AND NEW.recipient_confirmed_by IS DISTINCT FROM confirmation.user_id
    THEN
      RAISE EXCEPTION 'Confirming user does not match the challenge'
        USING ERRCODE = '23514';
    END IF;

    IF confirmation.recipient_hash IS DISTINCT FROM
      public.recipient_confirmation_hash(NEW)
    THEN
      RAISE EXCEPTION 'Recipient details no longer match the confirmation'
        USING ERRCODE = '23514';
    END IF;

    NEW.recipient_confirmed_by := confirmation.user_id;
    NEW.recipient_confirmed_at := confirmation.consumed_at;
  ELSIF NEW.recipient_confirmed_at IS NOT NULL
    OR NEW.recipient_confirmed_by IS NOT NULL
  THEN
    RAISE EXCEPTION 'Recipient confirmation requires a challenge reference'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    clock_timestamp(),
    NEW.recipient_confirmed_at
  );

  IF NEW.disabled_at IS NOT NULL THEN
    NEW.disabled_at := NEW.updated_at;
    NEW.is_default := false;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER accounts_guard_recipient_lifecycle
BEFORE INSERT OR UPDATE ON public.accounts
FOR EACH ROW
EXECUTE FUNCTION public.accounts_guard_recipient_lifecycle();