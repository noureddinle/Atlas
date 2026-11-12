CREATE FUNCTION public.billing_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Billing history must be preserved'
    USING ERRCODE = '23514';
END;
$function$;

CREATE FUNCTION public.invoices_preserve_document()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' OR NEW.issued_at IS NOT NULL
      OR NEW.paid_at IS NOT NULL OR NEW.voided_at IS NOT NULL THEN
      RAISE EXCEPTION 'Invoices must start as drafts'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF (
    NEW.id, NEW.merchant_id, NEW.mode,
    NEW.customer_id, NEW.currency, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.merchant_id, OLD.mode,
    OLD.customer_id, OLD.currency, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Invoice identity and customer scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status <> 'draft' AND (
    NEW.number, NEW.billing_details_encrypted,
    NEW.subtotal_minor, NEW.discount_minor, NEW.tax_minor,
    NEW.period_start, NEW.period_end, NEW.due_at, NEW.issued_at
  ) IS DISTINCT FROM (
    OLD.number, OLD.billing_details_encrypted,
    OLD.subtotal_minor, OLD.discount_minor, OLD.tax_minor,
    OLD.period_start, OLD.period_end, OLD.due_at, OLD.issued_at
  ) THEN
    RAISE EXCEPTION 'Issued invoice contents are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'draft' AND NEW.status IN ('open', 'paid', 'void'))
      OR
      (OLD.status = 'open' AND NEW.status IN ('paid', 'void', 'uncollectible'))
      OR
      (OLD.status = 'uncollectible' AND NEW.status IN ('paid', 'void'))
    ) THEN
      RAISE EXCEPTION 'Invalid invoice status transition'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.status = 'draft' AND NEW.status IN ('open', 'paid') THEN
      NEW.issued_at := clock_timestamp();

      IF NEW.subtotal_minor - NEW.discount_minor + NEW.tax_minor = 0 THEN
        NEW.status := 'paid';
      END IF;
    END IF;

    IF NEW.status = 'paid' THEN
      NEW.paid_at := clock_timestamp();
    END IF;

    IF NEW.status = 'void' THEN
      IF EXISTS (
        SELECT 1 FROM public.invoice_payments WHERE invoice_id = OLD.id
      ) THEN
        RAISE EXCEPTION 'An invoice with receipts cannot be voided'
          USING ERRCODE = '23514';
      END IF;

      IF OLD.status = 'draft' THEN
        NEW.issued_at := NULL;
      END IF;

      NEW.voided_at := clock_timestamp();
    END IF;
  ELSIF (NEW.issued_at, NEW.paid_at, NEW.voided_at)
        IS DISTINCT FROM
        (OLD.issued_at, OLD.paid_at, OLD.voided_at) THEN
    RAISE EXCEPTION 'Invoice timestamps are managed by the database'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, clock_timestamp());
  RETURN NEW;
END;
$function$;

CREATE TRIGGER invoices_preserve_document
BEFORE INSERT OR UPDATE ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.invoices_preserve_document();

CREATE TRIGGER invoices_no_delete
BEFORE DELETE ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.billing_reject_mutation();

CREATE FUNCTION public.invoice_items_require_draft()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  invoice_key UUID;
  invoice_status TEXT;
  price_amount BIGINT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    invoice_key := OLD.invoice_id;
  ELSE
    invoice_key := NEW.invoice_id;
  END IF;

  IF TG_OP = 'UPDATE' AND (
    NEW.id, NEW.invoice_id, NEW.merchant_id,
    NEW.mode, NEW.currency, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.invoice_id, OLD.merchant_id,
    OLD.mode, OLD.currency, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Invoice item identity is immutable'
      USING ERRCODE = '23514';
  END IF;

  SELECT status INTO invoice_status
  FROM public.invoices
  WHERE id = invoice_key
  FOR UPDATE;

  IF NOT FOUND OR invoice_status <> 'draft' THEN
    RAISE EXCEPTION 'Invoice items require a draft invoice'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF NEW.price_id IS NOT NULL THEN
    SELECT unit_amount_minor INTO price_amount
    FROM public.product_prices
    WHERE id = NEW.price_id;

    IF NOT FOUND OR price_amount IS DISTINCT FROM NEW.unit_amount_minor THEN
      RAISE EXCEPTION 'Invoice item must snapshot the referenced price amount'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER invoice_items_require_draft
BEFORE INSERT OR UPDATE OR DELETE ON public.invoice_items
FOR EACH ROW EXECUTE FUNCTION public.invoice_items_require_draft();

CREATE FUNCTION public.invoices_check_totals()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  invoice_key UUID;
  bill public.invoices%ROWTYPE;
  item_total NUMERIC;
  item_count BIGINT;
  collected NUMERIC;
BEGIN
  IF TG_TABLE_NAME = 'invoices' THEN
    invoice_key := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    invoice_key := OLD.invoice_id;
  ELSE
    invoice_key := NEW.invoice_id;
  END IF;

  SELECT * INTO bill
  FROM public.invoices
  WHERE id = invoice_key;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(line_amount_minor), 0), COUNT(*)
  INTO item_total, item_count
  FROM public.invoice_items
  WHERE invoice_id = invoice_key;

  SELECT COALESCE(SUM(amount_minor), 0)
  INTO collected
  FROM public.invoice_payments
  WHERE invoice_id = invoice_key;

  IF item_total <> bill.subtotal_minor THEN
    RAISE EXCEPTION 'Invoice subtotal must equal its line snapshots'
      USING ERRCODE = '23514';
  END IF;

  IF bill.issued_at IS NOT NULL AND item_count = 0 THEN
    RAISE EXCEPTION 'Issued invoices require at least one line'
      USING ERRCODE = '23514';
  END IF;

  IF bill.issued_at IS NULL AND collected <> 0 THEN
    RAISE EXCEPTION 'Unissued invoices cannot have receipts'
      USING ERRCODE = '23514';
  END IF;

  IF (bill.status = 'paid' AND collected < bill.total_minor)
    OR (
      bill.status IN ('open', 'uncollectible') AND
      collected >= bill.total_minor
    ) THEN
    RAISE EXCEPTION 'Invoice payment status must match captured receipts'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER invoices_check_totals
AFTER INSERT OR UPDATE ON public.invoices
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.invoices_check_totals();

CREATE CONSTRAINT TRIGGER invoice_items_check_totals
AFTER INSERT OR UPDATE OR DELETE ON public.invoice_items
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.invoices_check_totals();