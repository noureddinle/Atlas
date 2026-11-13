CREATE FUNCTION public.checkout_quotes_check_totals()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  session_key UUID;
  quote public.checkout_sessions%ROWTYPE;

  item_total NUMERIC;
  item_discount NUMERIC;
  item_count BIGINT;
  max_quantity INTEGER;

  tax_total NUMERIC;
  inclusive_tax_total NUMERIC;
  tax_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'checkout_sessions' THEN
    session_key := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    session_key := OLD.checkout_session_id;
  ELSE
    session_key := NEW.checkout_session_id;
  END IF;

  SELECT *
  INTO quote
  FROM public.checkout_sessions
  WHERE id = session_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Historical quotes retain their original contents and charges.
  IF quote.quote_xid IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    COALESCE(SUM(line_amount_minor), 0),
    COALESCE(SUM(discount_minor), 0),
    COUNT(*),
    COALESCE(MAX(quantity), 0)
  INTO item_total, item_discount, item_count, max_quantity
  FROM public.checkout_line_items
  WHERE checkout_session_id = session_key;

  IF item_count > 100 OR max_quantity > 10000 THEN
    RAISE EXCEPTION 'Checkout lines exceed supported limits'
      USING ERRCODE = '23514';
  END IF;

  IF quote.tax_calculation = 'rates' AND item_count = 0 THEN
    RAISE EXCEPTION 'Calculated checkout quotes require line items'
      USING ERRCODE = '23514';
  END IF;

  -- Manual amount-only checkout remains supported.
  IF item_count > 0 AND item_total <> quote.subtotal_minor THEN
    RAISE EXCEPTION 'Checkout subtotal must equal its line amounts'
      USING ERRCODE = '23514';
  END IF;

  SELECT
    COALESCE(SUM(amount_minor), 0),
    COALESCE(SUM(amount_minor) FILTER (WHERE inclusive), 0),
    COUNT(*)
  INTO tax_total, inclusive_tax_total, tax_count
  FROM public.checkout_line_item_taxes
  WHERE checkout_session_id = session_key;

  IF quote.tax_calculation = 'manual' THEN
    IF item_discount <> 0
      OR tax_count <> 0
      OR EXISTS (
        SELECT 1
        FROM public.checkout_line_items
        WHERE checkout_session_id = session_key
          AND (
            tax_rate_override
            OR tax_rate_id IS NOT NULL
          )
      ) THEN
      RAISE EXCEPTION
        'Manual checkout quotes cannot contain calculated line tax settings'
        USING ERRCODE = '23514';
    END IF;

    RETURN NULL;
  END IF;

  IF item_discount <> quote.discount_minor THEN
    RAISE EXCEPTION
      'Checkout discount must equal its line discount allocations'
      USING ERRCODE = '23514';
  END IF;

  IF tax_total <> quote.tax_minor
    OR inclusive_tax_total <> quote.inclusive_tax_minor THEN
    RAISE EXCEPTION
      'Checkout tax totals must equal their line snapshots'
      USING ERRCODE = '23514';
  END IF;

  IF quote.issuer_vat_status IS DISTINCT FROM 'registered' THEN
    IF tax_count <> 0
      OR quote.default_tax_rate_id IS NOT NULL
      OR EXISTS (
        SELECT 1
        FROM public.checkout_line_items
        WHERE checkout_session_id = session_key
          AND tax_rate_id IS NOT NULL
      ) THEN
      RAISE EXCEPTION
        'Only registered issuers can select checkout VAT rates'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    -- Check frozen values without consulting the current catalogue.
    IF EXISTS (
      SELECT 1
      FROM public.checkout_line_items AS item
      LEFT JOIN public.checkout_line_item_taxes AS tax
        ON tax.checkout_line_item_id = item.id
      WHERE item.checkout_session_id = session_key
        AND (
          tax.tax_rate_id IS DISTINCT FROM (
            CASE
              WHEN item.tax_rate_override THEN item.tax_rate_id
              ELSE quote.default_tax_rate_id
            END
          )
          OR (
            tax.checkout_line_item_id IS NOT NULL
            AND (
              tax.amount_minor IS DISTINCT FROM
                public.billing_tax_amount(
                  item.line_amount_minor - item.discount_minor,
                  tax.percentage,
                  tax.inclusive
                )
              OR tax.taxable_amount_minor IS DISTINCT FROM (
                CASE
                  WHEN tax.inclusive THEN
                    item.line_amount_minor
                      - item.discount_minor
                      - tax.amount_minor
                  ELSE
                    item.line_amount_minor - item.discount_minor
                END
              )
            )
          )
        )
    ) THEN
      RAISE EXCEPTION
        'Checkout tax snapshots must match their line selections and amounts'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER checkout_sessions_check_totals
AFTER INSERT OR UPDATE ON public.checkout_sessions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.checkout_quotes_check_totals();

CREATE CONSTRAINT TRIGGER checkout_line_items_check_totals
AFTER INSERT OR UPDATE OR DELETE ON public.checkout_line_items
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.checkout_quotes_check_totals();

CREATE CONSTRAINT TRIGGER checkout_line_item_taxes_check_totals
AFTER INSERT OR UPDATE OR DELETE ON public.checkout_line_item_taxes
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.checkout_quotes_check_totals();