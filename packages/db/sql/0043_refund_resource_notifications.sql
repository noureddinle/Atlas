-- Refund intent is immutable. Wake readers only when the public status changes.
-- Existing lifecycle/accounting guards remain authoritative; legacy rows stay immutable.
CREATE TRIGGER refunds_notify_resource_change
AFTER UPDATE ON public.refunds
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.notify_resource_change('refund');
