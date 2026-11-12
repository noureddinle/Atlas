ALTER TABLE public.product_prices
  ADD COLUMN plan_id UUID,
  ADD COLUMN pricing_type TEXT NOT NULL DEFAULT 'one_time',
  ADD COLUMN billing_interval TEXT,
  ADD COLUMN interval_count INTEGER,

  ADD CONSTRAINT product_prices_plan_fk
    FOREIGN KEY (plan_id, product_id, merchant_id, mode)
    REFERENCES public.product_plans (id, product_id, merchant_id, mode)
    ON DELETE RESTRICT,

  ADD CONSTRAINT product_prices_billing_terms CHECK (
    (
      pricing_type = 'one_time' AND
      billing_interval IS NULL AND
      interval_count IS NULL
    )
    OR (
      pricing_type = 'recurring' AND
      billing_interval IS NOT NULL AND
      interval_count IS NOT NULL AND
      billing_interval IN ('day', 'week', 'month', 'year') AND
      interval_count BETWEEN 1 AND 365
    )
  ),

  ADD CONSTRAINT product_prices_currency_context_key
    UNIQUE (id, merchant_id, mode, currency);

CREATE INDEX product_prices_plan_idx
  ON public.product_prices (
    merchant_id, mode, plan_id, created_at DESC, id DESC
  )
  WHERE plan_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.product_prices_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF (
    NEW.id, NEW.product_id, NEW.merchant_id, NEW.mode, NEW.currency,
    NEW.unit_amount_minor, NEW.plan_id, NEW.pricing_type,
    NEW.billing_interval, NEW.interval_count, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.product_id, OLD.merchant_id, OLD.mode, OLD.currency,
    OLD.unit_amount_minor, OLD.plan_id, OLD.pricing_type,
    OLD.billing_interval, OLD.interval_count, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Price identity, amount and billing terms are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());
  RETURN NEW;
END;
$function$;

COMMENT ON TABLE public.product_prices IS
  'Immutable one-time or recurring unit prices. Plan references are optional, including for lifetime tier offers.';