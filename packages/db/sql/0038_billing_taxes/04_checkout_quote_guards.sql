ALTER TABLE public.checkout_sessions
  ADD COLUMN quote_xid xid8;

ALTER TABLE public.checkout_sessions
  ALTER COLUMN quote_xid SET DEFAULT pg_current_xact_id();

CREATE FUNCTION public.checkout_sessions_guard_quote()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  merchant_vat_status TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.id,
      NEW.merchant_id,
      NEW.mode,
      NEW.currency,
      NEW.payment_link_id,
      NEW.invoice_id,
      NEW.amount_minor,
      NEW.subtotal_minor,
      NEW.discount_minor,
      NEW.tax_minor,
      NEW.inclusive_tax_minor,
      NEW.tax_calculation,
      NEW.default_tax_rate_id,
      NEW.issuer_vat_status,
      NEW.created_at,
      NEW.quote_xid
    ) IS DISTINCT FROM (
      OLD.id,
      OLD.merchant_id,
      OLD.mode,
      OLD.currency,
      OLD.payment_link_id,
      OLD.invoice_id,
      OLD.amount_minor,
      OLD.subtotal_minor,
      OLD.discount_minor,
      OLD.tax_minor,
      OLD.inclusive_tax_minor,
      OLD.tax_calculation,
      OLD.default_tax_rate_id,
      OLD.issuer_vat_status,
      OLD.created_at,
      OLD.quote_xid
    ) THEN
      RAISE EXCEPTION 'Checkout quote contents are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.status <> 'open'
    OR NEW.payment_id IS NOT NULL
    OR NEW.completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Checkout quotes must start open without a payment'
      USING ERRCODE = '23514';
  END IF;

  -- Never trust a caller-supplied creation transaction.
  NEW.quote_xid := pg_current_xact_id();

  IF NEW.tax_calculation = 'manual' THEN
    -- Compatibility with existing manual checkout inserts.
    NEW.subtotal_minor := COALESCE(
      NEW.subtotal_minor,
      NEW.amount_minor
    );

    RETURN NEW;
  END IF;

  IF NEW.invoice_id IS NOT NULL THEN
    RAISE EXCEPTION
      'Invoice collection must use its payable amount without recalculating VAT'
      USING ERRCODE = '23514';
  END IF;

  SELECT merchant.vat_status
  INTO merchant_vat_status
  FROM public.merchants AS merchant
  WHERE merchant.id = NEW.merchant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkout merchant does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF merchant_vat_status = 'unknown'
    OR NEW.issuer_vat_status IS DISTINCT FROM merchant_vat_status THEN
    RAISE EXCEPTION
      'Checkout VAT snapshot must match the configured merchant VAT status'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.default_tax_rate_id IS NOT NULL THEN
    PERFORM 1
    FROM public.tax_rates AS rate
    WHERE rate.id = NEW.default_tax_rate_id
      AND rate.merchant_id = NEW.merchant_id
      AND rate.mode = NEW.mode
      AND rate.active
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Checkout default tax rate must be active and match its merchant and mode'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER checkout_sessions_guard_quote
BEFORE INSERT OR UPDATE ON public.checkout_sessions
FOR EACH ROW
EXECUTE FUNCTION public.checkout_sessions_guard_quote();

CREATE TRIGGER checkout_sessions_no_delete
BEFORE DELETE ON public.checkout_sessions
FOR EACH ROW
EXECUTE FUNCTION public.billing_reject_mutation();

COMMENT ON COLUMN public.checkout_sessions.quote_xid IS
  'Database-managed creation transaction. Line and tax assembly is restricted to this transaction; null seals historical quotes.';