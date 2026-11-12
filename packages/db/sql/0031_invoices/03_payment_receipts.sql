CREATE FUNCTION public.billing_preserve_invoice_origin()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  bill public.invoices%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.invoice_id IS DISTINCT FROM OLD.invoice_id
      OR (
        OLD.invoice_id IS NOT NULL AND
        NEW.customer_id IS DISTINCT FROM OLD.customer_id
      ) THEN
      RAISE EXCEPTION 'Invoice origin and customer are fixed at creation'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.invoice_id IS NOT NULL THEN
    SELECT * INTO bill
    FROM public.invoices
    WHERE id = NEW.invoice_id
    FOR SHARE;

    IF NOT FOUND OR bill.status NOT IN ('open', 'uncollectible')
      OR NEW.customer_id IS DISTINCT FROM bill.customer_id THEN
      RAISE EXCEPTION 'Invoice collection requires a matching payable invoice'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER payments_preserve_invoice_origin
BEFORE INSERT OR UPDATE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.billing_preserve_invoice_origin();

CREATE TRIGGER checkout_sessions_preserve_invoice_origin
BEFORE INSERT OR UPDATE ON public.checkout_sessions
FOR EACH ROW EXECUTE FUNCTION public.billing_preserve_invoice_origin();

CREATE FUNCTION public.checkout_sessions_check_invoice_payment()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.invoice_id IS NOT NULL AND NEW.payment_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.payments
      WHERE id = NEW.payment_id
        AND invoice_id = NEW.invoice_id
        AND customer_id = NEW.customer_id
    ) THEN
    RAISE EXCEPTION 'Checkout payment must have the same invoice origin'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER checkout_sessions_check_invoice_payment
BEFORE INSERT OR UPDATE ON public.checkout_sessions
FOR EACH ROW EXECUTE FUNCTION public.checkout_sessions_check_invoice_payment();

CREATE FUNCTION public.invoice_payments_require_capture()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  bill public.invoices%ROWTYPE;
  receipt public.payments%ROWTYPE;
  existing public.invoice_payments%ROWTYPE;
BEGIN
  -- Repositories use the same lock order: invoice, then payment.
  SELECT * INTO bill
  FROM public.invoices
  WHERE id = NEW.invoice_id
  FOR UPDATE;

  IF NOT FOUND OR bill.issued_at IS NULL THEN
    RAISE EXCEPTION 'Payment receipts require an issued invoice'
      USING ERRCODE = '23514';
  END IF;

  -- Matching replays remain valid after the original payment is refunded.
  SELECT * INTO existing
  FROM public.invoice_payments
  WHERE payment_id = NEW.payment_id;

  IF FOUND THEN
    IF (
      existing.invoice_id, existing.merchant_id,
      existing.mode, existing.currency, existing.amount_minor
    ) IS DISTINCT FROM (
      NEW.invoice_id, NEW.merchant_id,
      NEW.mode, NEW.currency, NEW.amount_minor
    ) THEN
      RAISE EXCEPTION 'Payment receipt conflicts with its original invoice'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  SELECT * INTO receipt
  FROM public.payments
  WHERE id = NEW.payment_id
  FOR UPDATE;

  IF NOT FOUND
    OR receipt.status::text <> 'succeeded'
    OR receipt.amount_refunded_minor <> 0
    OR receipt.request_hash IS NULL
    OR receipt.capture_transaction_id IS NULL
    OR receipt.succeeded_at IS NULL
    OR receipt.invoice_id IS DISTINCT FROM NEW.invoice_id
    OR receipt.amount_minor IS DISTINCT FROM NEW.amount_minor
    OR receipt.customer_id IS DISTINCT FROM bill.customer_id THEN
    RAISE EXCEPTION 'Invoice receipt requires a matching unrefunded managed capture'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER invoice_payments_require_capture
BEFORE INSERT ON public.invoice_payments
FOR EACH ROW EXECUTE FUNCTION public.invoice_payments_require_capture();

CREATE TRIGGER invoice_payments_no_mutation
BEFORE UPDATE OR DELETE ON public.invoice_payments
FOR EACH ROW EXECUTE FUNCTION public.billing_reject_mutation();

CREATE FUNCTION public.invoice_payments_settle_invoice()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  UPDATE public.invoices AS bill
  SET status = 'paid'
  WHERE bill.id = NEW.invoice_id
    AND bill.status IN ('open', 'uncollectible')
    AND bill.total_minor <= (
      SELECT COALESCE(SUM(amount_minor), 0)
      FROM public.invoice_payments
      WHERE invoice_id = bill.id
    );

  RETURN NULL;
END;
$function$;

CREATE TRIGGER invoice_payments_settle_invoice
AFTER INSERT ON public.invoice_payments
FOR EACH ROW EXECUTE FUNCTION public.invoice_payments_settle_invoice();

CREATE CONSTRAINT TRIGGER invoice_payments_check_totals
AFTER INSERT ON public.invoice_payments
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.invoices_check_totals();