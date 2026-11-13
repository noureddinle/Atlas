CREATE FUNCTION public.billing_tax_amount(
  p_amount_minor BIGINT,
  p_percentage NUMERIC,
  p_inclusive BOOLEAN
)
RETURNS BIGINT
LANGUAGE plpgsql
IMMUTABLE
STRICT
PARALLEL SAFE
AS $function$
DECLARE
  rate_basis_points NUMERIC;
  denominator NUMERIC;
BEGIN
  IF p_amount_minor < 0
    OR p_percentage NOT BETWEEN 0 AND 100
    OR p_percentage <> round(p_percentage, 2) THEN
    RAISE EXCEPTION 'Invalid tax calculation input'
      USING ERRCODE = '22023';
  END IF;

  rate_basis_points := p_percentage * 100;

  denominator := CASE
    WHEN p_inclusive THEN 10000 + rate_basis_points
    ELSE 10000
  END;

  -- Exact half-up rounding for nonnegative values.
  -- NUMERIC intermediates prevent BIGINT multiplication overflow.
  RETURN div(
    2 * p_amount_minor::NUMERIC * rate_basis_points + denominator,
    2 * denominator
  )::BIGINT;
END;
$function$;

CREATE FUNCTION public.invoice_item_taxes_require_draft()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  invoice_key UUID;
  bill public.invoices%ROWTYPE;
  item public.invoice_items%ROWTYPE;
  rate public.tax_rates%ROWTYPE;

  expected_rate_id UUID;
  discounted_amount BIGINT;
  expected_tax BIGINT;
  expected_base BIGINT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.invoice_item_id,
      NEW.invoice_id,
      NEW.merchant_id,
      NEW.mode,
      NEW.currency,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.invoice_item_id,
      OLD.invoice_id,
      OLD.merchant_id,
      OLD.mode,
      OLD.currency,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Invoice tax identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  invoice_key := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.invoice_id
    ELSE NEW.invoice_id
  END;

  SELECT *
  INTO bill
  FROM public.invoices
  WHERE id = invoice_key
  FOR UPDATE;

  IF NOT FOUND OR bill.status <> 'draft' THEN
    RAISE EXCEPTION 'Invoice tax changes require a draft invoice'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF (
    NEW.merchant_id,
    NEW.mode,
    NEW.currency
  ) IS DISTINCT FROM (
    bill.merchant_id,
    bill.mode,
    bill.currency
  ) THEN
    RAISE EXCEPTION 'Invoice tax scope must match its invoice'
      USING ERRCODE = '23503';
  END IF;

  IF bill.tax_calculation <> 'rates'
    OR bill.issuer_vat_status IS DISTINCT FROM 'registered' THEN
    RAISE EXCEPTION
      'Tax snapshots require a registered issuer and rate-based calculation'
      USING ERRCODE = '23514';
  END IF;

  SELECT *
  INTO item
  FROM public.invoice_items
  WHERE id = NEW.invoice_item_id
    AND invoice_id = bill.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice tax must reference an item on its invoice'
      USING ERRCODE = '23503';
  END IF;

  expected_rate_id := CASE
    WHEN item.tax_rate_override THEN item.tax_rate_id
    ELSE bill.default_tax_rate_id
  END;

  IF expected_rate_id IS NULL
    OR NEW.tax_rate_id IS DISTINCT FROM expected_rate_id THEN
    RAISE EXCEPTION 'Invoice tax must match the item tax selection'
      USING ERRCODE = '23514';
  END IF;

  SELECT *
  INTO rate
  FROM public.tax_rates
  WHERE id = expected_rate_id
    AND merchant_id = bill.merchant_id
    AND mode = bill.mode
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tax rate must belong to the invoice merchant and mode'
      USING ERRCODE = '23503';
  END IF;

  IF NOT rate.active THEN
    RAISE EXCEPTION 'An archived rate cannot create or refresh a tax snapshot'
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
    RAISE EXCEPTION 'Invoice tax amounts must match the discounted line'
      USING ERRCODE = '23514';
  END IF;

  -- Snapshot catalogue values instead of trusting supplied labels or rates.
  NEW.display_name := rate.display_name;
  NEW.country := rate.country;
  NEW.percentage := rate.percentage;
  NEW.inclusive := rate.inclusive;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER invoice_item_taxes_require_draft
BEFORE INSERT OR UPDATE OR DELETE ON public.invoice_item_taxes
FOR EACH ROW
EXECUTE FUNCTION public.invoice_item_taxes_require_draft();

COMMENT ON FUNCTION public.billing_tax_amount(BIGINT, NUMERIC, BOOLEAN) IS
  'Exact half-up tax calculation in minor units, supporting inclusive and exclusive rates.';