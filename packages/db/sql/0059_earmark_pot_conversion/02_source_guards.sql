CREATE FUNCTION public.pot_transfers_guard_earmark_source()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  source_earmark public.earmarks%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.source_earmark_id IS DISTINCT FROM OLD.source_earmark_id THEN
      RAISE EXCEPTION 'Pot transfer earmark source is immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.source_earmark_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO source_earmark
  FROM public.earmarks
  WHERE id = NEW.source_earmark_id
    AND merchant_id = NEW.merchant_id
    AND wallet_id = NEW.wallet_id
    AND currency = NEW.currency
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversion source must belong to the transfer wallet'
      USING ERRCODE = '23514';
  END IF;

  IF source_earmark.archived_at IS NOT NULL
    OR source_earmark.amount_minor IS DISTINCT FROM NEW.amount_minor
  THEN
    RAISE EXCEPTION 'Conversion requires the full active earmark allocation'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER pot_transfers_guard_earmark_source
BEFORE INSERT OR UPDATE ON public.pot_transfers
FOR EACH ROW
EXECUTE FUNCTION public.pot_transfers_guard_earmark_source();

CREATE FUNCTION public.earmarks_guard_pot_conversion()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF ROW(
    NEW.name,
    NEW.amount_minor,
    NEW.target_amount_minor,
    NEW.archived_at
  ) IS NOT DISTINCT FROM ROW(
    OLD.name,
    OLD.amount_minor,
    OLD.target_amount_minor,
    OLD.archived_at
  ) THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.pot_transfers
    WHERE source_earmark_id = OLD.id
      AND status IN ('pending', 'processing')
  ) THEN
    RAISE EXCEPTION 'Earmark has an unfinished pot conversion'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER earmarks_guard_pot_conversion
BEFORE UPDATE ON public.earmarks
FOR EACH ROW
EXECUTE FUNCTION public.earmarks_guard_pot_conversion();