-- Verification cases use provider provenance as their environment scope.
CREATE FUNCTION public.notify_verification_case_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'resource_changes_v1',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', 'verification_case',
      'merchantId', NEW.merchant_id,
      'providerEnvironment', NEW.provider_environment,
      'resourceId', NEW.id
    )::text
  );

  RETURN NULL;
END;
$function$;

-- Wake readers when case status or hosted-link availability changes.
-- Lease, version and timestamp-only updates stay quiet.
CREATE TRIGGER verification_cases_notify_resource_change
AFTER UPDATE ON public.verification_cases
FOR EACH ROW
WHEN (
  ROW(
    OLD.status,
    OLD.hosted_url_encrypted,
    OLD.hosted_url_expires_at
  )
  IS DISTINCT FROM
  ROW(
    NEW.status,
    NEW.hosted_url_encrypted,
    NEW.hosted_url_expires_at
  )
)
EXECUTE FUNCTION public.notify_verification_case_change();

COMMENT ON FUNCTION public.notify_verification_case_change() IS
  'ID-only, transaction-bound verification wakeups. Consumers must authorize and reload current state.';