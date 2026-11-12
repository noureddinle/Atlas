CREATE FUNCTION public.products_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF (NEW.id, NEW.merchant_id, NEW.mode, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.merchant_id, OLD.mode, OLD.created_at) THEN
    RAISE EXCEPTION 'Product identity and scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());
  RETURN NEW;
END;
$function$;

CREATE TRIGGER products_preserve_identity
BEFORE UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.products_preserve_identity();

CREATE FUNCTION public.product_prices_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF (
    NEW.id, NEW.product_id, NEW.merchant_id, NEW.mode,
    NEW.currency, NEW.unit_amount_minor, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.product_id, OLD.merchant_id, OLD.mode,
    OLD.currency, OLD.unit_amount_minor, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Price identity, product binding, scope, currency and amount are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());
  RETURN NEW;
END;
$function$;

CREATE TRIGGER product_prices_preserve_identity
BEFORE UPDATE ON public.product_prices
FOR EACH ROW EXECUTE FUNCTION public.product_prices_preserve_identity();

CREATE FUNCTION public.product_catalog_reject_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Product catalogue records must be archived instead of deleted'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER products_no_delete
BEFORE DELETE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.product_catalog_reject_delete();

CREATE TRIGGER product_prices_no_delete
BEFORE DELETE ON public.product_prices
FOR EACH ROW EXECUTE FUNCTION public.product_catalog_reject_delete();
