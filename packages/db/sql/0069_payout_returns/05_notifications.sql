CREATE FUNCTION public.notify_payout_return_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'resource_changes',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', 'payout',
      'merchantId', NEW.merchant_id,
      'resourceId', NEW.payout_id
    )::text
  );

  RETURN NULL;
END;
$function$;

CREATE TRIGGER payout_returns_notify_resource_change
AFTER INSERT ON public.payout_returns
FOR EACH ROW
EXECUTE FUNCTION public.notify_payout_return_change();

CREATE TRIGGER payout_returns_notify_transaction_feed_insert
AFTER INSERT ON public.payout_returns
FOR EACH ROW
EXECUTE FUNCTION public.notify_transaction_feed_change();

COMMENT ON FUNCTION public.notify_payout_return_change() IS
  'Commit-bound, ID-only payout wakeups after a bank return. Consumers must reauthorize and reload current state.';
