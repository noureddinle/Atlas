-- Observe committed public-state changes without changing payout/accounting guards.
-- Payout intent fields are immutable; timestamp-only/private writes stay quiet.
CREATE TRIGGER payouts_notify_resource_change
AFTER UPDATE ON public.payouts
FOR EACH ROW
WHEN (
  ROW(OLD.status, OLD.paid_at)
  IS DISTINCT FROM
  ROW(NEW.status, NEW.paid_at)
)
EXECUTE FUNCTION public.notify_resource_change('payout');
