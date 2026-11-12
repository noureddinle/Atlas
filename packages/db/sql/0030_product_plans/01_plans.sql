CREATE TABLE public.product_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL,
  merchant_id UUID NOT NULL,
  mode public.env_mode NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT product_plans_context_key
    UNIQUE (id, product_id, merchant_id, mode),

  CONSTRAINT product_plans_product_fk
    FOREIGN KEY (product_id, merchant_id, mode)
    REFERENCES public.products (id, merchant_id, mode)
    ON DELETE RESTRICT,

  CONSTRAINT product_plans_name CHECK (
    length(name) BETWEEN 1 AND 200 AND
    name ~ '[^[:space:]]' AND
    name !~ '[[:cntrl:]]'
  ),

  CONSTRAINT product_plans_description CHECK (
    description IS NULL OR length(description) BETWEEN 1 AND 4000
  ),

  CONSTRAINT product_plans_metadata CHECK (
    jsonb_typeof(metadata) = 'object' AND
    octet_length(metadata::text) <= 16384
  ),

  CONSTRAINT product_plans_timestamps CHECK (
    updated_at >= created_at
  )
);

CREATE INDEX product_plans_product_created_idx
  ON public.product_plans (
    merchant_id, mode, product_id, created_at DESC, id DESC
  );

CREATE FUNCTION public.product_plans_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF (NEW.id, NEW.product_id, NEW.merchant_id, NEW.mode, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.product_id, OLD.merchant_id, OLD.mode, OLD.created_at) THEN
    RAISE EXCEPTION 'Plan identity and product scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());
  RETURN NEW;
END;
$function$;

CREATE TRIGGER product_plans_preserve_identity
BEFORE UPDATE ON public.product_plans
FOR EACH ROW EXECUTE FUNCTION public.product_plans_preserve_identity();

CREATE TRIGGER product_plans_no_delete
BEFORE DELETE ON public.product_plans
FOR EACH ROW EXECUTE FUNCTION public.product_catalog_reject_delete();