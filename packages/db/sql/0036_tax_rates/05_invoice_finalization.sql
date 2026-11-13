CREATE OR REPLACE FUNCTION public.invoices_preserve_document()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  merchant_vat_status TEXT;
  selected_rate RECORD;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' OR NEW.issued_at IS NOT NULL
      OR NEW.paid_at IS NOT NULL OR NEW.voided_at IS NOT NULL THEN
      RAISE EXCEPTION 'Invoices must start as drafts'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF (
    NEW.id, NEW.merchant_id, NEW.mode,
    NEW.customer_id, NEW.currency, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.merchant_id, OLD.mode,
    OLD.customer_id, OLD.currency, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Invoice identity and customer scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status <> 'draft' AND (
    NEW.number, NEW.billing_details_encrypted,
    NEW.subtotal_minor, NEW.discount_minor, NEW.tax_minor,
    NEW.inclusive_tax_minor, NEW.tax_calculation,
    NEW.default_tax_rate_id, NEW.issuer_vat_status,
    NEW.period_start, NEW.period_end, NEW.due_at, NEW.issued_at
  ) IS DISTINCT FROM (
    OLD.number, OLD.billing_details_encrypted,
    OLD.subtotal_minor, OLD.discount_minor, OLD.tax_minor,
    OLD.inclusive_tax_minor, OLD.tax_calculation,
    OLD.default_tax_rate_id, OLD.issuer_vat_status,
    OLD.period_start, OLD.period_end, OLD.due_at, OLD.issued_at
  ) THEN
    RAISE EXCEPTION 'Issued invoice contents are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.tax_calculation = 'rates'
    AND NEW.tax_calculation <> 'rates' THEN
    RAISE EXCEPTION
      'Rate-based invoices cannot revert to manual tax calculation'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'draft' AND NEW.status IN ('open', 'paid', 'void'))
      OR
      (OLD.status = 'open' AND NEW.status IN ('paid', 'void', 'uncollectible'))
      OR
      (OLD.status = 'uncollectible' AND NEW.status IN ('paid', 'void'))
    ) THEN
      RAISE EXCEPTION 'Invalid invoice status transition'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.status = 'draft' AND NEW.status IN ('open', 'paid') THEN
      IF NEW.tax_calculation = 'rates' THEN
        SELECT merchant.vat_status
        INTO merchant_vat_status
        FROM public.merchants AS merchant
        WHERE merchant.id = NEW.merchant_id
        FOR SHARE;

        IF NOT FOUND
          OR merchant_vat_status = 'unknown'
          OR NEW.issuer_vat_status
             IS DISTINCT FROM merchant_vat_status THEN
          RAISE EXCEPTION
            'Invoice VAT snapshot must match the configured merchant VAT status'
            USING ERRCODE = '23514';
        END IF;

        IF NEW.issuer_vat_status <> 'registered' AND (
          NEW.default_tax_rate_id IS NOT NULL
          OR NEW.tax_minor <> 0
          OR NEW.inclusive_tax_minor <> 0
        ) THEN
          RAISE EXCEPTION
            'Exempt and out-of-scope issuers cannot charge VAT'
            USING ERRCODE = '23514';
        END IF;

        -- Lock selected rates in a consistent order until commit.
        FOR selected_rate IN
          SELECT rate.id, rate.active
          FROM public.tax_rates AS rate
          WHERE rate.merchant_id = NEW.merchant_id
            AND rate.mode = NEW.mode
            AND (
              rate.id = NEW.default_tax_rate_id
              OR EXISTS (
                SELECT 1
                FROM public.invoice_items AS item
                WHERE item.invoice_id = NEW.id
                  AND item.tax_rate_override
                  AND item.tax_rate_id = rate.id
              )
            )
          ORDER BY rate.id
          FOR SHARE OF rate
        LOOP
          IF NOT selected_rate.active THEN
            RAISE EXCEPTION
              'Invoice tax selections must be active when issued'
              USING ERRCODE = '23514';
          END IF;
        END LOOP;
      END IF;

      NEW.issued_at := clock_timestamp();

      -- Generated columns are not available in BEFORE triggers.
      IF (
        NEW.subtotal_minor - NEW.discount_minor
          + (NEW.tax_minor - NEW.inclusive_tax_minor)
      ) = 0 THEN
        NEW.status := 'paid';
      END IF;
    END IF;

    IF NEW.status = 'paid' THEN
      NEW.paid_at := clock_timestamp();
    END IF;

    IF NEW.status = 'void' THEN
      IF EXISTS (
        SELECT 1
        FROM public.invoice_payments
        WHERE invoice_id = OLD.id
      ) THEN
        RAISE EXCEPTION 'An invoice with receipts cannot be voided'
          USING ERRCODE = '23514';
      END IF;

      IF OLD.status = 'draft' THEN
        NEW.issued_at := NULL;
      END IF;

      NEW.voided_at := clock_timestamp();
    END IF;
  ELSIF (
    NEW.issued_at,
    NEW.paid_at,
    NEW.voided_at
  ) IS DISTINCT FROM (
    OLD.issued_at,
    OLD.paid_at,
    OLD.voided_at
  ) THEN
    RAISE EXCEPTION 'Invoice timestamps are managed by the database'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    clock_timestamp()
  );

  RETURN NEW;
END;
$function$;