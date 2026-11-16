-- Observe subscription state and billing configuration.
-- Timestamp-only updates stay quiet.
CREATE TRIGGER subscriptions_notify_resource_change
AFTER UPDATE ON public.subscriptions
FOR EACH ROW
WHEN (
  ROW(
    OLD.price_id,
    OLD.quantity,
    OLD.status,
    OLD.billing_anchor_at,
    OLD.current_period_start,
    OLD.current_period_end,
    OLD.next_invoice_at,
    OLD.cancel_at_period_end,
    OLD.canceled_at,
    OLD.tax_calculation,
    OLD.default_tax_rate_id,
    OLD.metadata
  )
  IS DISTINCT FROM
  ROW(
    NEW.price_id,
    NEW.quantity,
    NEW.status,
    NEW.billing_anchor_at,
    NEW.current_period_start,
    NEW.current_period_end,
    NEW.next_invoice_at,
    NEW.cancel_at_period_end,
    NEW.canceled_at,
    NEW.tax_calculation,
    NEW.default_tax_rate_id,
    NEW.metadata
  )
)
EXECUTE FUNCTION public.notify_resource_change('subscription');