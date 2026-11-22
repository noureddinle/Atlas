CREATE FUNCTION public.notify_transaction_feed_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
DECLARE
  target_merchant_id UUID;
  target_mode public.env_mode;
BEGIN
  IF TG_TABLE_NAME = 'refunds' THEN
    -- The recorded payment owns the refund's merchant and mode.
    SELECT payment.merchant_id, payment.mode
      INTO target_merchant_id, target_mode
    FROM public.payments AS payment
    WHERE payment.id = NEW.payment_id;
  ELSE
    target_merchant_id := NEW.merchant_id;
    target_mode := NEW.mode;
  END IF;

  IF target_merchant_id IS NULL OR target_mode IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM pg_catalog.pg_notify(
    'resource_changes_v1',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', 'transaction_feed',
      'merchantId', target_merchant_id,
      'mode', target_mode,
      'resourceId', target_merchant_id
    )::text
  );

  RETURN NULL;
END;
$function$;

CREATE TRIGGER payments_notify_transaction_feed_insert
AFTER INSERT ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.notify_transaction_feed_change();

CREATE TRIGGER payments_notify_transaction_feed_update
AFTER UPDATE ON public.payments
FOR EACH ROW
WHEN (
  ROW(OLD.status, OLD.amount_refunded_minor)
  IS DISTINCT FROM
  ROW(NEW.status, NEW.amount_refunded_minor)
)
EXECUTE FUNCTION public.notify_transaction_feed_change();

CREATE TRIGGER refunds_notify_transaction_feed_insert
AFTER INSERT ON public.refunds
FOR EACH ROW
EXECUTE FUNCTION public.notify_transaction_feed_change();

CREATE TRIGGER refunds_notify_transaction_feed_update
AFTER UPDATE ON public.refunds
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.notify_transaction_feed_change();

CREATE TRIGGER payouts_notify_transaction_feed_insert
AFTER INSERT ON public.payouts
FOR EACH ROW
EXECUTE FUNCTION public.notify_transaction_feed_change();

CREATE TRIGGER payouts_notify_transaction_feed_update
AFTER UPDATE ON public.payouts
FOR EACH ROW
WHEN (
  ROW(OLD.status, OLD.paid_at)
  IS DISTINCT FROM
  ROW(NEW.status, NEW.paid_at)
)
EXECUTE FUNCTION public.notify_transaction_feed_change();

COMMENT ON FUNCTION public.notify_transaction_feed_change() IS
  'Commit-bound, ID-only transaction-feed wakeups. Consumers must reauthorize access and reload current state.';