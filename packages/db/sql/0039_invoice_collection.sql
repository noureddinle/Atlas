-- Reuse existing invoice origins. No new collection table or copied VAT state.
CREATE FUNCTION public.billing_guard_invoice_collection()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  bill public.invoices%ROWTYPE;
  remaining NUMERIC;
BEGIN
  IF NEW.invoice_id IS NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'payments' THEN
    -- Recorded provider outcomes must still be accepted after an uncertain result.
    IF NEW.status::text NOT IN ('created', 'pending') THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
      IF OLD.status::text <> 'created' OR NEW.status::text <> 'pending' THEN RETURN NEW; END IF;
    END IF;
  END IF;

  SELECT * INTO bill FROM public.invoices
  WHERE id = NEW.invoice_id AND merchant_id = NEW.merchant_id
    AND mode = NEW.mode AND currency = NEW.currency
  FOR UPDATE;
  IF NOT FOUND OR bill.status NOT IN ('open', 'uncollectible')
    OR bill.issued_at IS NULL OR bill.customer_id IS DISTINCT FROM NEW.customer_id
    OR NEW.payment_link_id IS NOT NULL THEN
    RAISE EXCEPTION 'Invoice collection requires a matching payable invoice'
      USING ERRCODE = '23514', CONSTRAINT = 'billing_invoice_not_collectible';
  END IF;
  SELECT bill.total_minor::numeric - COALESCE(SUM(amount_minor), 0)
  INTO remaining FROM public.invoice_payments WHERE invoice_id = bill.id;
  IF NEW.amount_minor <= 0 OR NEW.amount_minor::numeric > remaining THEN
    RAISE EXCEPTION 'Invoice collection exceeds the remaining balance'
      USING ERRCODE = '23514', CONSTRAINT = 'billing_invoice_balance_changed';
  END IF;

  IF TG_TABLE_NAME = 'payments' AND EXISTS (
    SELECT 1 FROM public.payments AS payment
    WHERE payment.invoice_id = bill.id AND payment.id <> NEW.id AND (
      payment.status::text IN ('created', 'pending') OR (
        payment.status::text IN ('succeeded', 'partially_refunded', 'refunded') AND NOT EXISTS (
          SELECT 1 FROM public.invoice_payments AS receipt WHERE receipt.payment_id = payment.id
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Invoice already has an unsettled payment'
      USING ERRCODE = '23514', CONSTRAINT = 'billing_invoice_payment_in_progress';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER payments_guard_invoice_collection
BEFORE INSERT OR UPDATE OF status ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.billing_guard_invoice_collection();

CREATE TRIGGER checkout_sessions_guard_invoice_collection
BEFORE INSERT ON public.checkout_sessions
FOR EACH ROW EXECUTE FUNCTION public.billing_guard_invoice_collection();

CREATE FUNCTION public.invoices_guard_collection_void()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.status = 'void' AND OLD.status <> 'void' AND EXISTS (
    SELECT 1 FROM public.payments AS payment
    WHERE payment.invoice_id = OLD.id AND (
      payment.status::text IN ('created', 'pending') OR (
        payment.status::text IN ('succeeded', 'partially_refunded', 'refunded') AND NOT EXISTS (
          SELECT 1 FROM public.invoice_payments AS receipt WHERE receipt.payment_id = payment.id
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Invoice cannot be voided while a payment may still succeed'
      USING ERRCODE = '23514', CONSTRAINT = 'billing_invoice_payment_in_progress';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER invoices_guard_collection_void
BEFORE UPDATE OF status ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.invoices_guard_collection_void();
