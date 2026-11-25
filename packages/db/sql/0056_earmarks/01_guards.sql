CREATE FUNCTION public.earmarks_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.archived_at IS NOT NULL THEN
      RAISE EXCEPTION 'New earmarks must be active'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id,
    NEW.merchant_id,
    NEW.wallet_id,
    NEW.currency,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.merchant_id,
    OLD.wallet_id,
    OLD.currency,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Earmark identity, ownership and wallet are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.archived_at IS NOT NULL THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Archived earmarks are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    statement_timestamp()
  );

  IF NEW.archived_at IS NOT NULL THEN
    NEW.archived_at := NEW.updated_at;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER earmarks_preserve_identity
BEFORE INSERT OR UPDATE ON public.earmarks
FOR EACH ROW
EXECUTE FUNCTION public.earmarks_preserve_identity();

CREATE FUNCTION public.earmarks_reject_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Earmarks must be archived instead of deleted'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER earmarks_no_delete
BEFORE DELETE ON public.earmarks
FOR EACH ROW
EXECUTE FUNCTION public.earmarks_reject_delete();