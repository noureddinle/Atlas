ALTER TABLE public.invoices
  ADD COLUMN subscription_id UUID,
  ADD COLUMN subscription_price_id UUID,
  ADD COLUMN subscription_quantity INTEGER,

  ADD CONSTRAINT invoices_subscription_fk
    FOREIGN KEY (
      subscription_id, merchant_id, mode, customer_id, currency
    )
    REFERENCES public.subscriptions (
      id, merchant_id, mode, customer_id, currency
    )
    ON DELETE RESTRICT,

  ADD CONSTRAINT invoices_subscription_price_fk
    FOREIGN KEY (subscription_price_id, merchant_id, mode, currency)
    REFERENCES public.product_prices (id, merchant_id, mode, currency)
    ON DELETE RESTRICT,

  ADD CONSTRAINT invoices_subscription_period CHECK (
    (
      subscription_id IS NULL AND
      subscription_price_id IS NULL AND
      subscription_quantity IS NULL
    )
    OR (
      subscription_id IS NOT NULL AND
      subscription_price_id IS NOT NULL AND
      subscription_quantity IS NOT NULL AND
      subscription_quantity > 0 AND
      period_start IS NOT NULL AND
      period_end IS NOT NULL
    )
  );

CREATE UNIQUE INDEX invoices_subscription_period_key
  ON public.invoices (subscription_id, period_start)
  WHERE subscription_id IS NOT NULL AND status <> 'void';

CREATE FUNCTION public.invoices_preserve_subscription_source()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  subscription public.subscriptions%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.subscription_id,
      NEW.subscription_price_id,
      NEW.subscription_quantity
    ) IS DISTINCT FROM (
      OLD.subscription_id,
      OLD.subscription_price_id,
      OLD.subscription_quantity
    ) OR (
      OLD.subscription_id IS NOT NULL AND
      (NEW.period_start, NEW.period_end)
        IS DISTINCT FROM
      (OLD.period_start, OLD.period_end)
    ) THEN
      RAISE EXCEPTION 'Invoice subscription source and period are immutable'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.subscription_id IS NOT NULL THEN
    SELECT * INTO subscription
    FROM public.subscriptions
    WHERE id = NEW.subscription_id
    FOR SHARE;

    IF NOT FOUND
      OR subscription.status IN ('paused', 'canceled')
      OR (NEW.period_start, NEW.period_end)
        IS DISTINCT FROM
        (subscription.current_period_start, subscription.current_period_end) THEN
      RAISE EXCEPTION 'Subscription invoice must match its current billable period'
        USING ERRCODE = '23514';
    END IF;

    NEW.subscription_price_id := subscription.price_id;
    NEW.subscription_quantity := subscription.quantity;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER invoices_preserve_subscription_source
BEFORE INSERT OR UPDATE ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.invoices_preserve_subscription_source();

CREATE FUNCTION public.subscription_invoices_check_items()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  invoice_key UUID;
  bill public.invoices%ROWTYPE;
  billed_quantity BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'invoices' THEN
    invoice_key := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    invoice_key := OLD.invoice_id;
  ELSE
    invoice_key := NEW.invoice_id;
  END IF;

  SELECT * INTO bill
  FROM public.invoices
  WHERE id = invoice_key;

  IF NOT FOUND OR bill.subscription_id IS NULL OR bill.issued_at IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(quantity), 0)
  INTO billed_quantity
  FROM public.invoice_items
  WHERE invoice_id = invoice_key
    AND price_id = bill.subscription_price_id;

  IF billed_quantity <> bill.subscription_quantity THEN
    RAISE EXCEPTION 'Subscription invoice must include its agreed quantity and price'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER subscription_invoices_check_items
AFTER INSERT OR UPDATE ON public.invoices
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.subscription_invoices_check_items();

CREATE CONSTRAINT TRIGGER subscription_invoice_items_check_terms
AFTER INSERT OR UPDATE OR DELETE ON public.invoice_items
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.subscription_invoices_check_items();

COMMENT ON COLUMN public.invoices.subscription_id IS
  'Optional origin. One-time purchases and manual invoices do not require a subscription.';