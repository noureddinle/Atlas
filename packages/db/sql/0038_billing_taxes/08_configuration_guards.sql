CREATE FUNCTION public.billing_guard_tax_configuration()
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
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.id,
      OLD.merchant_id,
      OLD.mode,
      OLD.currency,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Billing identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.tax_calculation = 'rates'
      AND NEW.tax_calculation <> 'rates' THEN
      RAISE EXCEPTION
        'Rate-based billing cannot revert to manual tax calculation'
        USING ERRCODE = '23514';
    END IF;

    -- Preserve unrelated updates after rate archival or VAT profile changes.
    IF (
      NEW.tax_calculation,
      NEW.default_tax_rate_id
    ) IS NOT DISTINCT FROM (
      OLD.tax_calculation,
      OLD.default_tax_rate_id
    ) THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Existing manual billing does not require a configured VAT profile.
  IF NEW.tax_calculation = 'manual' THEN
    RETURN NEW;
  END IF;

  SELECT merchant.vat_status
  INTO merchant_vat_status
  FROM public.merchants AS merchant
  WHERE merchant.id = NEW.merchant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Billing merchant does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF merchant_vat_status = 'unknown' THEN
    RAISE EXCEPTION
      'Configure the merchant VAT status before enabling calculated taxation'
      USING ERRCODE = '23514';
  END IF;

  -- A configured merchant may explicitly select no default tax.
  IF NEW.default_tax_rate_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF merchant_vat_status <> 'registered' THEN
    RAISE EXCEPTION
      'Only VAT-registered merchants can select billing tax rates'
      USING ERRCODE = '23514';
  END IF;

  PERFORM 1
  FROM public.tax_rates AS rate
  WHERE rate.id = NEW.default_tax_rate_id
    AND rate.merchant_id = NEW.merchant_id
    AND rate.mode = NEW.mode
    AND rate.active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Billing default tax rate must be active and match its merchant and mode'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER payment_links_guard_tax_configuration
BEFORE INSERT OR UPDATE ON public.payment_links
FOR EACH ROW
EXECUTE FUNCTION public.billing_guard_tax_configuration();

CREATE TRIGGER subscriptions_guard_tax_configuration
BEFORE INSERT OR UPDATE ON public.subscriptions
FOR EACH ROW
EXECUTE FUNCTION public.billing_guard_tax_configuration();