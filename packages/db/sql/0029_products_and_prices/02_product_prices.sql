CREATE TABLE public.product_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL,
  merchant_id UUID NOT NULL,
  mode public.env_mode NOT NULL,
  currency CHAR(3) NOT NULL,
  unit_amount_minor BIGINT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT product_prices_scope_key UNIQUE (id, merchant_id, mode),

  CONSTRAINT product_prices_product_scope_fk
    FOREIGN KEY (product_id, merchant_id, mode)
    REFERENCES public.products (id, merchant_id, mode)
    ON DELETE RESTRICT,

  CONSTRAINT product_prices_currency_format CHECK (
    currency ~ '^[A-Z]{3}$'
  ),

  CONSTRAINT product_prices_amount_positive CHECK (unit_amount_minor > 0),

  CONSTRAINT product_prices_metadata_shape CHECK (
    jsonb_typeof(metadata) = 'object' AND
    octet_length(metadata::text) <= 16384
  ),

  CONSTRAINT product_prices_timestamps CHECK (updated_at >= created_at)
);

CREATE INDEX product_prices_product_created_idx
  ON public.product_prices (
    merchant_id, mode, product_id, created_at DESC, id DESC
  );

COMMENT ON TABLE public.product_prices IS
  'One-time unit prices. Product binding, scope, currency and amount are immutable; create another price to reprice a product.';

COMMENT ON COLUMN public.product_prices.unit_amount_minor IS
  'Positive integer minor units. JSON APIs serialize amounts as decimal integer strings.';

COMMENT ON COLUMN public.product_prices.active IS
  'Archive by setting false. An active price is usable only while its product is also active.';
