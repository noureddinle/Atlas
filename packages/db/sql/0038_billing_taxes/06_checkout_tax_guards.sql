CREATE FUNCTION public.checkout_line_item_taxes_guard_quote()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  session_key UUID;
  quote public.checkout_sessions%ROWTYPE;
  item public.checkout_line_items%ROWTYPE;
  rate public.tax_rates%ROWTYPE;

  selected_rate_id UUID;
  discounted_amount BIGINT;
  expected_tax BIGINT;
  expected_base BIGINT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.checkout_line_item_id,
      NEW.checkout_session_id,
      NEW.merchant_id,
      NEW.mode,
      NEW.currency,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.checkout_line_item_id,
      OLD.checkout_session_id,
      OLD.merchant_id,
      OLD.mode,
      OLD.currency,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Checkout tax identity and scope are immutable'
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
      'Checkout taxes can only change while creating their quote'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF quote.tax_calculation <> 'rates'
    OR quote.issuer_vat_status IS DISTINCT FROM 'registered' THEN
    RAISE EXCEPTION
      'Checkout tax snapshots require a registered issuer and rate-based calculation'
      USING ERRCODE = '23514';
  END IF;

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
    RAISE EXCEPTION 'Checkout tax scope must match its quote'
      USING ERRCODE = '23503';
  END IF;

  SELECT *
  INTO item
  FROM public.checkout_line_items
  WHERE id = NEW.checkout_line_item_id
    AND checkout_session_id = quote.id
    AND merchant_id = quote.merchant_id
    AND mode = quote.mode
    AND currency = quote.currency;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkout tax must reference a line on its quote'
      USING ERRCODE = '23503';
  END IF;

  selected_rate_id := CASE
    WHEN item.tax_rate_override THEN item.tax_rate_id
    ELSE quote.default_tax_rate_id
  END;

  IF selected_rate_id IS NULL
    OR NEW.tax_rate_id IS DISTINCT FROM selected_rate_id THEN
    RAISE EXCEPTION
      'Checkout tax snapshot must match its line tax selection'
      USING ERRCODE = '23514';
  END IF;

  SELECT *
  INTO rate
  FROM public.tax_rates
  WHERE id = selected_rate_id
    AND merchant_id = quote.merchant_id
    AND mode = quote.mode
    AND active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Checkout tax rate must be active and match its merchant and mode'
      USING ERRCODE = '23514';
  END IF;

  discounted_amount := item.line_amount_minor - item.discount_minor;

  expected_tax := public.billing_tax_amount(
    discounted_amount,
    rate.percentage,
    rate.inclusive
  );

  expected_base := CASE
    WHEN rate.inclusive THEN discounted_amount - expected_tax
    ELSE discounted_amount
  END;

  IF (
    NEW.taxable_amount_minor,
    NEW.amount_minor
  ) IS DISTINCT FROM (
    expected_base,
    expected_tax
  ) THEN
    RAISE EXCEPTION
      'Checkout tax amounts must match the discounted line'
      USING ERRCODE = '23514';
  END IF;

  -- Freeze catalogue values instead of trusting supplied labels or rates.
  NEW.display_name := rate.display_name;
  NEW.country := rate.country;
  NEW.percentage := rate.percentage;
  NEW.inclusive := rate.inclusive;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER checkout_line_item_taxes_guard_quote
BEFORE INSERT OR UPDATE OR DELETE ON public.checkout_line_item_taxes
FOR EACH ROW
EXECUTE FUNCTION public.checkout_line_item_taxes_guard_quote();