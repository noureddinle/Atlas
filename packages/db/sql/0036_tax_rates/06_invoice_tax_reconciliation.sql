CREATE OR REPLACE FUNCTION public.invoices_check_totals()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  invoice_key UUID;
  bill public.invoices%ROWTYPE;

  item_total NUMERIC;
  item_discount NUMERIC;
  item_count BIGINT;

  tax_total NUMERIC;
  inclusive_tax_total NUMERIC;
  tax_count BIGINT;

  collected NUMERIC;
BEGIN
  IF TG_TABLE_NAME = 'invoices' THEN
    invoice_key := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    invoice_key := OLD.invoice_id;
  ELSE
    invoice_key := NEW.invoice_id;
  END IF;

  SELECT *
  INTO bill
  FROM public.invoices
  WHERE id = invoice_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT
    COALESCE(SUM(line_amount_minor), 0),
    COALESCE(SUM(discount_minor), 0),
    COUNT(*)
  INTO item_total, item_discount, item_count
  FROM public.invoice_items
  WHERE invoice_id = invoice_key;

  SELECT
    COALESCE(SUM(amount_minor), 0),
    COALESCE(SUM(amount_minor) FILTER (WHERE inclusive), 0),
    COUNT(*)
  INTO tax_total, inclusive_tax_total, tax_count
  FROM public.invoice_item_taxes
  WHERE invoice_id = invoice_key;

  SELECT COALESCE(SUM(amount_minor), 0)
  INTO collected
  FROM public.invoice_payments
  WHERE invoice_id = invoice_key;

  IF item_total <> bill.subtotal_minor THEN
    RAISE EXCEPTION 'Invoice subtotal must equal its line snapshots'
      USING ERRCODE = '23514';
  END IF;

  IF bill.issued_at IS NOT NULL AND item_count = 0 THEN
    RAISE EXCEPTION 'Issued invoices require at least one line'
      USING ERRCODE = '23514';
  END IF;

  IF bill.tax_calculation = 'manual' THEN
    -- Preserve legacy invoice-level discounts and manually supplied tax.
    IF item_discount <> 0
      OR tax_count <> 0
      OR EXISTS (
        SELECT 1
        FROM public.invoice_items
        WHERE invoice_id = invoice_key
          AND (
            tax_rate_override
            OR tax_rate_id IS NOT NULL
          )
      ) THEN
      RAISE EXCEPTION
        'Manual invoices cannot contain calculated line tax settings or allocations'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    IF item_discount <> bill.discount_minor THEN
      RAISE EXCEPTION
        'Invoice discount must equal its line discount allocations'
        USING ERRCODE = '23514';
    END IF;

    IF tax_total <> bill.tax_minor
      OR inclusive_tax_total <> bill.inclusive_tax_minor THEN
      RAISE EXCEPTION
        'Invoice tax totals must equal their line snapshots'
        USING ERRCODE = '23514';
    END IF;

    IF bill.issuer_vat_status IS DISTINCT FROM 'registered' THEN
      IF tax_count <> 0
        OR bill.default_tax_rate_id IS NOT NULL
        OR EXISTS (
          SELECT 1
          FROM public.invoice_items
          WHERE invoice_id = invoice_key
            AND tax_rate_id IS NOT NULL
        ) THEN
        RAISE EXCEPTION
          'Only registered issuers can select VAT rates or contain tax snapshots'
          USING ERRCODE = '23514';
      END IF;
    ELSE
      -- Validate frozen values without consulting current rate activity
      -- or mutable catalogue labels.
      IF EXISTS (
        SELECT 1
        FROM public.invoice_items AS item
        LEFT JOIN public.invoice_item_taxes AS tax
          ON tax.invoice_item_id = item.id
        WHERE item.invoice_id = invoice_key
          AND (
            tax.tax_rate_id IS DISTINCT FROM (
              CASE
                WHEN item.tax_rate_override THEN item.tax_rate_id
                ELSE bill.default_tax_rate_id
              END
            )
            OR (
              tax.invoice_item_id IS NOT NULL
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
          'Invoice tax snapshots must match their line selections and discounted amounts'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  IF bill.issued_at IS NULL AND collected <> 0 THEN
    RAISE EXCEPTION 'Unissued invoices cannot have receipts'
      USING ERRCODE = '23514';
  END IF;

  IF (bill.status = 'paid' AND collected < bill.total_minor)
    OR (
      bill.status IN ('open', 'uncollectible')
      AND collected >= bill.total_minor
    ) THEN
    RAISE EXCEPTION
      'Invoice payment status must match captured receipts'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER invoice_item_taxes_check_totals
AFTER INSERT OR UPDATE OR DELETE ON public.invoice_item_taxes
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.invoices_check_totals();