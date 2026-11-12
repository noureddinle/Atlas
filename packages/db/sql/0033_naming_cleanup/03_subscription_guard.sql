-- Refresh the stored function body after renaming its referenced plan table.
CREATE OR REPLACE FUNCTION public.subscriptions_require_recurring_price()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  price public.product_prices%ROWTYPE;
BEGIN
  SELECT * INTO price
  FROM public.product_prices
  WHERE id = NEW.price_id;

  IF NOT FOUND OR price.pricing_type <> 'recurring' THEN
    RAISE EXCEPTION 'Subscriptions require a recurring price'
      USING ERRCODE = '23514';
  END IF;

  PERFORM 1
  FROM public.products
  WHERE id = price.product_id AND active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscriptions require an active product'
      USING ERRCODE = '23514';
  END IF;

  IF price.plan_id IS NOT NULL THEN
    PERFORM 1
    FROM public.plans
    WHERE id = price.plan_id AND active
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Subscriptions require an active plan'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  PERFORM 1
  FROM public.product_prices
  WHERE id = price.id AND active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscriptions require an active price'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;
