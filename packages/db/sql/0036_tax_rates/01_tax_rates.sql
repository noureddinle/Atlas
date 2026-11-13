CREATE TABLE public.tax_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  merchant_id UUID NOT NULL
    REFERENCES public.merchants(id) ON DELETE RESTRICT,

  mode public.env_mode NOT NULL,

  display_name TEXT NOT NULL,
  description TEXT,

  percentage NUMERIC NOT NULL,
  inclusive BOOLEAN NOT NULL DEFAULT false,

  country TEXT NOT NULL DEFAULT 'MA',
  active BOOLEAN NOT NULL DEFAULT true,

  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT tax_rates_scope_key
    UNIQUE (id, merchant_id, mode),

  CONSTRAINT tax_rates_display_name_format CHECK (
    length(display_name) BETWEEN 1 AND 200 AND
    display_name ~ '[^[:space:]]' AND
    display_name !~ '[[:cntrl:]]'
  ),

  CONSTRAINT tax_rates_description_length CHECK (
    description IS NULL OR
    length(description) BETWEEN 1 AND 4000
  ),

  CONSTRAINT tax_rates_percentage CHECK (
    percentage BETWEEN 0 AND 100 AND
    percentage = round(percentage, 2)
  ),

  CONSTRAINT tax_rates_country_format CHECK (
    country ~ '^[A-Z]{2}$'
  ),

  CONSTRAINT tax_rates_timestamps CHECK (
    isfinite(created_at) AND
    isfinite(updated_at) AND
    updated_at >= created_at
  )
);

CREATE INDEX tax_rates_created_idx
  ON public.tax_rates (
    merchant_id,
    mode,
    created_at DESC,
    id DESC
  );

CREATE FUNCTION public.tax_rates_preserve_definition()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF (
    NEW.id,
    NEW.merchant_id,
    NEW.mode,
    NEW.percentage,
    NEW.inclusive,
    NEW.country,
    NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id,
    OLD.merchant_id,
    OLD.mode,
    OLD.percentage,
    OLD.inclusive,
    OLD.country,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION
      'Tax rate identity, scope, percentage, inclusion and country are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    statement_timestamp()
  );

  RETURN NEW;
END;
$function$;

CREATE TRIGGER tax_rates_preserve_definition
BEFORE UPDATE ON public.tax_rates
FOR EACH ROW
EXECUTE FUNCTION public.tax_rates_preserve_definition();

CREATE TRIGGER tax_rates_no_delete
BEFORE DELETE ON public.tax_rates
FOR EACH ROW
EXECUTE FUNCTION public.billing_reject_mutation();

COMMENT ON TABLE public.tax_rates IS
  'Merchant tax rate catalogue, isolated by merchant and test/live mode.';

COMMENT ON COLUMN public.tax_rates.percentage IS
  'Exact percentage with at most two fractional decimal places; 20 means 20%.';

COMMENT ON COLUMN public.tax_rates.inclusive IS
  'Whether the configured price already includes this tax.';

COMMENT ON COLUMN public.tax_rates.active IS
  'Archive by setting false. Historical invoice tax snapshots remain unchanged.';