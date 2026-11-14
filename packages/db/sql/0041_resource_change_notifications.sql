-- Existing resources are read during stream preflight.
-- Notify readers when their stored state changes.
CREATE FUNCTION public.notify_resource_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'resource_changes_v1',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', TG_ARGV[0],
      'merchantId', NEW.merchant_id,
      'mode', NEW.mode,
      'resourceId', NEW.id
    )::text
  );

  RETURN NULL;
END;
$function$;

-- Ignore timestamp-only writes and private metadata changes.
CREATE TRIGGER payments_notify_resource_change
AFTER UPDATE ON public.payments
FOR EACH ROW
WHEN (
  ROW(
    OLD.status,
    OLD.amount_refunded_minor,
    OLD.failure_code,
    OLD.succeeded_at,
    OLD.customer_id,
    OLD.invoice_id,
    OLD.version
  )
  IS DISTINCT FROM
  ROW(
    NEW.status,
    NEW.amount_refunded_minor,
    NEW.failure_code,
    NEW.succeeded_at,
    NEW.customer_id,
    NEW.invoice_id,
    NEW.version
  )
)
EXECUTE FUNCTION public.notify_resource_change('payment');

-- Quote contents and line items are immutable after creation.
CREATE TRIGGER checkout_sessions_notify_resource_change
AFTER UPDATE ON public.checkout_sessions
FOR EACH ROW
WHEN (
  ROW(OLD.status, OLD.locale, OLD.expires_at, OLD.completed_at)
  IS DISTINCT FROM
  ROW(NEW.status, NEW.locale, NEW.expires_at, NEW.completed_at)
)
EXECUTE FUNCTION public.notify_resource_change('checkout_session');

-- Reclaimed attempts matter; lease heartbeats do not.
CREATE TRIGGER assistant_jobs_notify_resource_change
AFTER UPDATE ON public.assistant_jobs
FOR EACH ROW
WHEN (
  ROW(
    OLD.status,
    OLD.attempts,
    OLD.result_encrypted,
    OLD.failure_code,
    OLD.started_at,
    OLD.completed_at
  )
  IS DISTINCT FROM
  ROW(
    NEW.status,
    NEW.attempts,
    NEW.result_encrypted,
    NEW.failure_code,
    NEW.started_at,
    NEW.completed_at
  )
)
EXECUTE FUNCTION public.notify_resource_change('assistant_job');

COMMENT ON FUNCTION public.notify_resource_change() IS
  'ID-only, transaction-bound wakeups. Consumers must reread and authorize current state; notifications are not durable events.';