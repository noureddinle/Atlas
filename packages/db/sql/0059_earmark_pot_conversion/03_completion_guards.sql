CREATE FUNCTION public.pot_transfers_check_earmark_conversion()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  target_earmark_id UUID;
  conversion public.pot_transfers%ROWTYPE;
  source_earmark public.earmarks%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'earmarks' THEN
    target_earmark_id := NEW.id;
  ELSE
    target_earmark_id := NEW.source_earmark_id;
  END IF;

  IF target_earmark_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Read the final state, including later changes in this transaction.
  SELECT * INTO conversion
  FROM public.pot_transfers
  WHERE source_earmark_id = target_earmark_id
    AND status IN ('pending', 'processing', 'succeeded');

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO source_earmark
  FROM public.earmarks
  WHERE id = target_earmark_id
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversion source earmark is unavailable'
      USING ERRCODE = '23514';
  END IF;

  IF source_earmark.amount_minor IS DISTINCT FROM conversion.amount_minor THEN
    RAISE EXCEPTION 'Conversion must preserve the full source allocation'
      USING ERRCODE = '23514';
  END IF;

  IF conversion.status = 'succeeded' THEN
    IF source_earmark.archived_at IS NULL THEN
      RAISE EXCEPTION 'Successful conversion must archive its source earmark'
        USING ERRCODE = '23514';
    END IF;
  ELSIF source_earmark.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Unfinished conversion requires an active source earmark'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER pot_transfers_earmark_conversion
AFTER INSERT OR UPDATE ON public.pot_transfers
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.pot_transfers_check_earmark_conversion();

CREATE CONSTRAINT TRIGGER earmarks_pot_conversion
AFTER INSERT OR UPDATE ON public.earmarks
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.pot_transfers_check_earmark_conversion();