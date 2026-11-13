CREATE FUNCTION public.checkout_line_items_guard_quote()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  session_key UUID;
  quote public.checkout_sessions%ROWTYPE;
  selected_rate_id UUID;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.id,
      NEW.checkout_session_id,
      NEW.merchant_id,
      NEW.mode,
      NEW.currency
    ) IS DISTINCT FROM (
      OLD.id,
      OLD.checkout_session_id,
      OLD.merchant_id,
      OLD.mode,
      OLD.currency
    ) THEN
      RAISE EXCEPTION 'Checkout line identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  session_key := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.checkout_session_id
    ELSE NEW.checkout_session_id
  END;

  SELECT *
  INTO quote
  FROM public.checkout_sessions
  WHERE id = session_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkout quote does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF quote.quote_xid IS DISTINCT FROM pg_current_xact_id()
    OR quote.status <> 'open'
    OR quote.payment_id IS NOT NULL THEN
    RAISE EXCEPTION
      'Checkout lines can only change while creating their quote'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  -- Existing repository inserts omit these derived scope fields.
  IF TG_OP = 'INSERT' THEN
    NEW.merchant_id := COALESCE(
      NEW.merchant_id,
      quote.merchant_id
    );

    NEW.mode := COALESCE(
      NEW.mode,
      quote.mode
    );

    NEW.currency := COALESCE(
      NEW.currency,
      quote.currency
    );
  END IF;

  IF (
    NEW.merchant_id,
    NEW.mode,
    NEW.currency
  ) IS DISTINCT FROM (
    quote.merchant_id,
    quote.mode,
    quote.currency
  ) THEN
    RAISE EXCEPTION 'Checkout line scope must match its quote'
      USING ERRCODE = '23503';
  END IF;

  IF quote.tax_calculation = 'manual' THEN
    IF NEW.discount_minor <> 0
      OR NEW.tax_rate_override
      OR NEW.tax_rate_id IS NOT NULL THEN
      RAISE EXCEPTION
        'Manual checkout lines cannot contain calculated tax selections or discounts'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NOT NEW.tax_rate_override
    AND NEW.tax_rate_id IS NOT NULL THEN
    RAISE EXCEPTION
      'Inherited checkout taxation cannot specify an override rate'
      USING ERRCODE = '23514';
  END IF;

  selected_rate_id := CASE
    WHEN NEW.tax_rate_override THEN NEW.tax_rate_id
    ELSE quote.default_tax_rate_id
  END;

  IF selected_rate_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF quote.issuer_vat_status IS DISTINCT FROM 'registered' THEN
    RAISE EXCEPTION
      'Only VAT-registered issuers can select checkout tax rates'
      USING ERRCODE = '23514';
  END IF;

  PERFORM 1
  FROM public.tax_rates AS rate
  WHERE rate.id = selected_rate_id
    AND rate.merchant_id = quote.merchant_id
    AND rate.mode = quote.mode
    AND rate.active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Checkout line tax rate must be active and match its merchant and mode'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER checkout_line_items_guard_quote
BEFORE INSERT OR UPDATE OR DELETE ON public.checkout_line_items
FOR EACH ROW
EXECUTE FUNCTION public.checkout_line_items_guard_quote();