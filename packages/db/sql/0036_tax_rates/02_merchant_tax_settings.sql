ALTER TABLE public.merchants
  ADD COLUMN identifiant_fiscal TEXT,
  ADD COLUMN vat_status TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN vat_exemption_reason TEXT,
  ADD COLUMN vat_exemption_reference TEXT,

  ADD CONSTRAINT merchants_identifiant_fiscal_format CHECK (
    identifiant_fiscal IS NULL OR (
      length(identifiant_fiscal) BETWEEN 1 AND 64 AND
      identifiant_fiscal ~ '[^[:space:]]' AND
      identifiant_fiscal !~ '[[:cntrl:]]'
    )
  ),

  ADD CONSTRAINT merchants_vat_status CHECK (
    vat_status IN ('unknown', 'registered', 'exempt', 'out_of_scope')
  ),

  ADD CONSTRAINT merchants_vat_registration CHECK (
    vat_status <> 'registered' OR
    identifiant_fiscal IS NOT NULL
  ),

  ADD CONSTRAINT merchants_vat_exemption_reason_format CHECK (
    vat_exemption_reason IS NULL OR (
      length(vat_exemption_reason) BETWEEN 1 AND 1000 AND
      vat_exemption_reason ~ '[^[:space:]]' AND
      vat_exemption_reason !~ '[[:cntrl:]]'
    )
  ),

  ADD CONSTRAINT merchants_vat_exemption_reference_format CHECK (
    vat_exemption_reference IS NULL OR (
      length(vat_exemption_reference) BETWEEN 1 AND 255 AND
      vat_exemption_reference ~ '[^[:space:]]' AND
      vat_exemption_reference !~ '[[:cntrl:]]'
    )
  ),

  ADD CONSTRAINT merchants_vat_exemption_details CHECK (
    (
      vat_status IN ('exempt', 'out_of_scope') AND
      vat_exemption_reason IS NOT NULL
    )
    OR (
      vat_status IN ('unknown', 'registered') AND
      vat_exemption_reason IS NULL AND
      vat_exemption_reference IS NULL
    )
  );

CREATE TABLE public.merchant_tax_settings (
  merchant_id UUID NOT NULL
    REFERENCES public.merchants(id) ON DELETE RESTRICT,

  mode public.env_mode NOT NULL,
  default_tax_rate_id UUID,

  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  PRIMARY KEY (merchant_id, mode),

  CONSTRAINT merchant_tax_settings_default_rate_fk
    FOREIGN KEY (default_tax_rate_id, merchant_id, mode)
    REFERENCES public.tax_rates (id, merchant_id, mode)
    ON DELETE RESTRICT,

  CONSTRAINT merchant_tax_settings_timestamps CHECK (
    isfinite(created_at) AND
    isfinite(updated_at) AND
    updated_at >= created_at
  )
);

CREATE INDEX merchant_tax_settings_default_rate_idx
  ON public.merchant_tax_settings (default_tax_rate_id)
  WHERE default_tax_rate_id IS NOT NULL;

CREATE FUNCTION public.merchant_tax_settings_validate()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  rate_active BOOLEAN;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.merchant_id,
      NEW.mode,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.merchant_id,
      OLD.mode,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION
        'Merchant tax settings identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;

    NEW.updated_at := GREATEST(
      OLD.updated_at,
      statement_timestamp()
    );

    IF NEW.default_tax_rate_id
       IS NOT DISTINCT FROM OLD.default_tax_rate_id THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.default_tax_rate_id IS NOT NULL THEN
    SELECT rate.active
    INTO rate_active
    FROM public.tax_rates AS rate
    WHERE rate.id = NEW.default_tax_rate_id
      AND rate.merchant_id = NEW.merchant_id
      AND rate.mode = NEW.mode
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Default tax rate must belong to the same merchant and mode'
        USING ERRCODE = '23503';
    END IF;

    IF NOT rate_active THEN
      RAISE EXCEPTION
        'An archived tax rate cannot be assigned as the default'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER merchant_tax_settings_validate
BEFORE INSERT OR UPDATE ON public.merchant_tax_settings
FOR EACH ROW
EXECUTE FUNCTION public.merchant_tax_settings_validate();

COMMENT ON COLUMN public.merchants.vat_status IS
  'Explicit merchant VAT treatment. Unknown requires configuration before automatic tax calculation.';

COMMENT ON COLUMN public.merchants.vat_exemption_reason IS
  'Merchant-declared reason for exemption or treatment outside the scope of VAT.';

COMMENT ON COLUMN public.merchants.vat_exemption_reference IS
  'Optional legal reference supporting the declared VAT treatment.';

COMMENT ON TABLE public.merchant_tax_settings IS
  'Merchant tax defaults configured independently for test and live mode.';

COMMENT ON COLUMN public.merchant_tax_settings.default_tax_rate_id IS
  'Only active rates may be newly assigned. Billing must revalidate eligibility when resolving this default.';