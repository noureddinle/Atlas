CREATE FUNCTION public.subscriptions_require_recurring_price()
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
    FROM public.product_plans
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

CREATE FUNCTION public.subscriptions_preserve_contract()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.canceled_at IS NOT NULL THEN
      RAISE EXCEPTION 'Subscriptions must start pending'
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
    RAISE EXCEPTION 'Subscription identity and customer scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF (NEW.price_id, NEW.quantity, NEW.billing_anchor_at)
     IS DISTINCT FROM
     (OLD.price_id, OLD.quantity, OLD.billing_anchor_at)
     AND NEW.current_period_start = OLD.current_period_start THEN
    RAISE EXCEPTION 'Price changes require a new billing period'
      USING ERRCODE = '23514';
  END IF;

  IF (NEW.current_period_start, NEW.current_period_end)
     IS DISTINCT FROM
     (OLD.current_period_start, OLD.current_period_end) THEN
    IF OLD.status = 'canceled'
      OR OLD.cancel_at_period_end
      OR NEW.current_period_start < OLD.current_period_end THEN
      RAISE EXCEPTION 'Subscription periods cannot overlap or advance after cancellation'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status = 'pending' AND NEW.status IN ('active', 'canceled'))
    OR
    (OLD.status = 'active' AND NEW.status IN ('past_due', 'paused', 'canceled'))
    OR
    (OLD.status = 'past_due' AND NEW.status IN ('active', 'paused', 'canceled'))
    OR
    (OLD.status = 'paused' AND NEW.status IN ('active', 'canceled'))
  ) THEN
    RAISE EXCEPTION 'Invalid subscription status transition'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'canceled' AND OLD.status <> 'canceled' THEN
    NEW.canceled_at := clock_timestamp();
    NEW.cancel_at_period_end := false;
    NEW.next_invoice_at := NULL;
  ELSIF NEW.canceled_at IS DISTINCT FROM OLD.canceled_at THEN
    RAISE EXCEPTION 'Subscription cancellation timestamp is managed by the database'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, clock_timestamp());
  RETURN NEW;
END;
$function$;

CREATE TRIGGER subscriptions_preserve_contract
BEFORE INSERT OR UPDATE ON public.subscriptions
FOR EACH ROW EXECUTE FUNCTION public.subscriptions_preserve_contract();

CREATE TRIGGER subscriptions_require_recurring_price
BEFORE INSERT OR UPDATE OF price_id ON public.subscriptions
FOR EACH ROW EXECUTE FUNCTION public.subscriptions_require_recurring_price();

CREATE TRIGGER subscriptions_no_delete
BEFORE DELETE ON public.subscriptions
FOR EACH ROW EXECUTE FUNCTION public.billing_reject_mutation();