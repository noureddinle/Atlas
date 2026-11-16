CREATE TRIGGER invoices_notify_resource_change
AFTER UPDATE ON public.invoices
FOR EACH ROW
WHEN (
  ROW(
    OLD.customer_id, OLD.currency, OLD.number, OLD.status,
    OLD.subtotal_minor, OLD.discount_minor, OLD.tax_minor, OLD.total_minor,
    OLD.tax_calculation, OLD.default_tax_rate_id,
    OLD.issuer_vat_status, OLD.inclusive_tax_minor,
    OLD.period_start, OLD.period_end, OLD.due_at,
    OLD.issued_at, OLD.paid_at, OLD.voided_at,
    OLD.subscription_id, OLD.subscription_price_id,
    OLD.subscription_quantity, OLD.metadata
  )
  IS DISTINCT FROM
  ROW(
    NEW.customer_id, NEW.currency, NEW.number, NEW.status,
    NEW.subtotal_minor, NEW.discount_minor, NEW.tax_minor, NEW.total_minor,
    NEW.tax_calculation, NEW.default_tax_rate_id,
    NEW.issuer_vat_status, NEW.inclusive_tax_minor,
    NEW.period_start, NEW.period_end, NEW.due_at,
    NEW.issued_at, NEW.paid_at, NEW.voided_at,
    NEW.subscription_id, NEW.subscription_price_id,
    NEW.subscription_quantity, NEW.metadata
  )
)
EXECUTE FUNCTION public.notify_resource_change('invoice');

-- Receipt changes must wake the owning invoice.
CREATE FUNCTION public.notify_invoice_payment_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'resource_changes_v1',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', 'invoice',
      'merchantId', NEW.merchant_id,
      'mode', NEW.mode,
      'resourceId', NEW.invoice_id
    )::text
  );

  RETURN NULL;
END;
$function$;

CREATE TRIGGER invoice_payments_notify_resource_change
AFTER INSERT ON public.invoice_payments
FOR EACH ROW
EXECUTE FUNCTION public.notify_invoice_payment_change();

COMMENT ON FUNCTION public.notify_invoice_payment_change() IS
  'ID-only invoice wakeups for committed capture receipts. Consumers must authorize and reload current invoice and balance.';