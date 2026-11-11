CREATE TABLE public.merchant_checkout_origins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id),
  mode public.env_mode NOT NULL,
  origin TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT merchant_checkout_origins_scope_origin_key
    UNIQUE (merchant_id, mode, origin),

  CONSTRAINT merchant_checkout_origins_origin_format CHECK (
    octet_length(origin) BETWEEN 1 AND 2048 AND
    origin = lower(origin) AND
    origin ~ '^https?://[^/?#@*[:space:][:cntrl:]]+$'
  ),

  CONSTRAINT merchant_checkout_origins_live_https CHECK (
    mode = 'test' OR origin LIKE 'https://%'
  ),

  CONSTRAINT merchant_checkout_origins_timestamps CHECK (
    updated_at >= created_at
  )
);

COMMENT ON TABLE public.merchant_checkout_origins IS
  'Approved checkout return origins, scoped to merchant and test/live mode.';

COMMENT ON COLUMN public.merchant_checkout_origins.origin IS
  'Canonical URL.origin: scheme, host and optional port. Application code validates and canonicalizes the URL before writing.';

COMMENT ON COLUMN public.merchant_checkout_origins.active IS
  'Only active rows may authorize checkout success and cancel destinations.';