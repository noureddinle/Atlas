ALTER TABLE public.product_plans RENAME TO plans;

ALTER TABLE public.plans
  RENAME CONSTRAINT product_plans_pkey TO plans_pkey;
ALTER TABLE public.plans
  RENAME CONSTRAINT product_plans_context_key TO plans_context_key;
ALTER TABLE public.plans
  RENAME CONSTRAINT product_plans_product_fk TO plans_product_fk;
ALTER TABLE public.plans
  RENAME CONSTRAINT product_plans_name TO plans_name;
ALTER TABLE public.plans
  RENAME CONSTRAINT product_plans_description TO plans_description;
ALTER TABLE public.plans
  RENAME CONSTRAINT product_plans_metadata TO plans_metadata;
ALTER TABLE public.plans
  RENAME CONSTRAINT product_plans_timestamps TO plans_timestamps;

ALTER INDEX public.product_plans_product_created_idx
  RENAME TO plans_product_created_idx;

ALTER FUNCTION public.product_plans_preserve_identity()
  RENAME TO plans_preserve_identity;

ALTER TRIGGER product_plans_preserve_identity ON public.plans
  RENAME TO plans_preserve_identity;
ALTER TRIGGER product_plans_no_delete ON public.plans
  RENAME TO plans_no_delete;
