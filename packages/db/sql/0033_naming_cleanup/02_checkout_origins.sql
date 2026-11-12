ALTER TABLE public.merchant_checkout_origins RENAME TO checkout_origins;

ALTER TABLE public.checkout_origins
  RENAME CONSTRAINT merchant_checkout_origins_pkey TO checkout_origins_pkey;
ALTER TABLE public.checkout_origins
  RENAME CONSTRAINT merchant_checkout_origins_merchant_id_fkey
  TO checkout_origins_merchant_id_fkey;
ALTER TABLE public.checkout_origins
  RENAME CONSTRAINT merchant_checkout_origins_scope_origin_key
  TO checkout_origins_scope_origin_key;
ALTER TABLE public.checkout_origins
  RENAME CONSTRAINT merchant_checkout_origins_origin_format
  TO checkout_origins_origin_format;
ALTER TABLE public.checkout_origins
  RENAME CONSTRAINT merchant_checkout_origins_live_https
  TO checkout_origins_live_https;
ALTER TABLE public.checkout_origins
  RENAME CONSTRAINT merchant_checkout_origins_timestamps
  TO checkout_origins_timestamps;
