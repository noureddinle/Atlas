CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE RESTRICT,
  mode public.env_mode NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT products_scope_key UNIQUE (id, merchant_id, mode),

  CONSTRAINT products_name_format CHECK (
    length(name) BETWEEN 1 AND 200 AND
    name ~ '[^[:space:]]' AND
    name !~ '[[:cntrl:]]'
  ),

  CONSTRAINT products_description_length CHECK (
    description IS NULL OR length(description) BETWEEN 1 AND 4000
  ),

  CONSTRAINT products_image_url_format CHECK (
    image_url IS NULL OR (
      length(image_url) <= 2048 AND
      image_url ~ '^https://[^/?#@[:space:][:cntrl:]]+([/?#][^[:space:][:cntrl:]]*)?$'
    )
  ),

  CONSTRAINT products_metadata_shape CHECK (
    jsonb_typeof(metadata) = 'object' AND
    octet_length(metadata::text) <= 16384
  ),

  CONSTRAINT products_timestamps CHECK (updated_at >= created_at)
);

CREATE INDEX products_created_idx
  ON public.products (merchant_id, mode, created_at DESC, id DESC);

COMMENT ON TABLE public.products IS
  'Merchant product catalogue, isolated by merchant and test/live mode.';

COMMENT ON COLUMN public.products.active IS
  'Archive by setting false. Checkout eligibility requires both an active product and an active price.';

COMMENT ON COLUMN public.products.image_url IS
  'Optional HTTPS display asset without URL credentials. Application code performs full URL validation.';
