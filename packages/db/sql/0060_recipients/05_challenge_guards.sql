CREATE FUNCTION public.recipient_challenges_guard_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  recipient public.accounts%ROWTYPE;
  checked_at TIMESTAMPTZ;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW IS NOT DISTINCT FROM OLD THEN
      RETURN NEW;
    END IF;

    IF ROW(
      NEW.id, NEW.merchant_id, NEW.recipient_id, NEW.user_id,
      NEW.token_hash, NEW.recipient_hash, NEW.max_attempts,
      NEW.created_at, NEW.expires_at
    ) IS DISTINCT FROM ROW(
      OLD.id, OLD.merchant_id, OLD.recipient_id, OLD.user_id,
      OLD.token_hash, OLD.recipient_hash, OLD.max_attempts,
      OLD.created_at, OLD.expires_at
    ) THEN
      RAISE EXCEPTION 'Recipient challenge identity and binding are immutable'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.consumed_at IS NOT NULL OR OLD.revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'Completed recipient challenges are immutable'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.revoked_at IS NOT NULL THEN
      IF ROW(
        NEW.attempt_count, NEW.consumed_at, NEW.mfa_method
      ) IS DISTINCT FROM ROW(
        OLD.attempt_count, OLD.consumed_at, OLD.mfa_method
      ) THEN
        RAISE EXCEPTION 'Challenge revocation cannot change other state'
          USING ERRCODE = '23514';
      END IF;

      NEW.revoked_at := clock_timestamp();
      RETURN NEW;
    END IF;
  ELSE
    IF NEW.attempt_count IS DISTINCT FROM 0
      OR NEW.consumed_at IS NOT NULL
      OR NEW.revoked_at IS NOT NULL
      OR NEW.mfa_method IS NOT NULL
    THEN
      RAISE EXCEPTION 'New recipient challenges must be unused'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  -- Repositories lock merchant, recipient, then challenge before this write.
  SELECT * INTO recipient
  FROM public.accounts AS a
  WHERE a.id = NEW.recipient_id
    AND a.merchant_id = NEW.merchant_id
  FOR NO KEY UPDATE;

  IF NOT FOUND OR recipient.recipient_status <> 'pending_confirmation' THEN
    RAISE EXCEPTION 'Recipient is unavailable for confirmation'
      USING ERRCODE = '23514';
  END IF;

  checked_at := clock_timestamp();

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := checked_at;
  END IF;

  IF NEW.expires_at IS NULL
    OR NOT isfinite(NEW.expires_at)
    OR NEW.expires_at <= checked_at
  THEN
    RAISE EXCEPTION 'Recipient challenge has expired'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.attempt_count >= OLD.max_attempts THEN
    RAISE EXCEPTION 'Recipient challenge attempts are exhausted'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.recipient_hash IS DISTINCT FROM
    public.recipient_confirmation_hash(recipient)
  THEN
    RAISE EXCEPTION 'Recipient details no longer match the challenge'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.consumed_at IS NOT NULL THEN
      IF NEW.attempt_count IS DISTINCT FROM OLD.attempt_count THEN
        RAISE EXCEPTION 'Consumption cannot change failed attempts'
          USING ERRCODE = '23514';
      END IF;

      NEW.consumed_at := checked_at;
    ELSIF NEW.attempt_count IS DISTINCT FROM OLD.attempt_count + 1
      OR NEW.mfa_method IS NOT NULL
    THEN
      RAISE EXCEPTION 'A failed attempt must increment the counter by one'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER recipient_challenges_guard_lifecycle
BEFORE INSERT OR UPDATE ON public.recipient_confirmation_challenges
FOR EACH ROW
EXECUTE FUNCTION public.recipient_challenges_guard_lifecycle();

CREATE FUNCTION public.recipient_challenges_reject_removal()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Recipient challenge history cannot be removed'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER recipient_challenges_no_delete
BEFORE DELETE ON public.recipient_confirmation_challenges
FOR EACH ROW
EXECUTE FUNCTION public.recipient_challenges_reject_removal();

CREATE TRIGGER recipient_challenges_no_truncate
BEFORE TRUNCATE ON public.recipient_confirmation_challenges
FOR EACH STATEMENT
EXECUTE FUNCTION public.recipient_challenges_reject_removal();