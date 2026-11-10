CREATE TABLE public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id),
  mode public.env_mode NOT NULL,
  name_encrypted TEXT,
  email_encrypted TEXT,
  email_index TEXT,
  phone_encrypted TEXT,
  phone_index TEXT,
  external_reference TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  anonymized_at TIMESTAMPTZ,

  CONSTRAINT customers_scope_key UNIQUE (id, merchant_id, mode),

  CONSTRAINT customers_email_pair CHECK (
    (email_encrypted IS NULL) = (email_index IS NULL)
  ),

  CONSTRAINT customers_phone_pair CHECK (
    (phone_encrypted IS NULL) = (phone_index IS NULL)
  ),

  CONSTRAINT customers_ciphertexts_nonempty CHECK (
    (name_encrypted IS NULL OR length(name_encrypted) > 0) AND
    (email_encrypted IS NULL OR length(email_encrypted) > 0) AND
    (phone_encrypted IS NULL OR length(phone_encrypted) > 0)
  ),

  CONSTRAINT customers_email_index_format CHECK (
    email_index IS NULL OR
    email_index ~ '^[a-z0-9]{1,8}_[A-Za-z0-9_-]{43}$'
  ),

  CONSTRAINT customers_phone_index_format CHECK (
    phone_index IS NULL OR
    phone_index ~ '^[a-z0-9]{1,8}_[A-Za-z0-9_-]{43}$'
  ),

  CONSTRAINT customers_external_reference_length CHECK (
    external_reference IS NULL OR
    length(external_reference) BETWEEN 1 AND 255
  ),

  CONSTRAINT customers_metadata_shape CHECK (
    jsonb_typeof(metadata) = 'object' AND
    octet_length(metadata::text) <= 16384
  ),

  CONSTRAINT customers_timestamps CHECK (
    updated_at >= created_at AND
    (
      anonymized_at IS NULL OR
      (anonymized_at >= created_at AND updated_at >= anonymized_at)
    )
  ),

  CONSTRAINT customers_anonymized_fields_cleared CHECK (
    anonymized_at IS NULL OR (
      name_encrypted IS NULL AND
      email_encrypted IS NULL AND email_index IS NULL AND
      phone_encrypted IS NULL AND phone_index IS NULL AND
      external_reference IS NULL AND metadata = '{}'::jsonb
    )
  )
);

CREATE UNIQUE INDEX customers_email_key
  ON public.customers (merchant_id, mode, email_index)
  WHERE email_index IS NOT NULL;

CREATE INDEX customers_phone_idx
  ON public.customers (merchant_id, mode, phone_index)
  WHERE phone_index IS NOT NULL;

CREATE INDEX customers_created_idx
  ON public.customers (merchant_id, mode, created_at DESC, id DESC);

ALTER TABLE public.payments
  ADD COLUMN customer_id UUID,
  ADD CONSTRAINT payments_customer_scope_fk
    FOREIGN KEY (customer_id, merchant_id, mode)
    REFERENCES public.customers (id, merchant_id, mode)
    ON DELETE RESTRICT;

ALTER TABLE public.checkout_sessions
  ADD COLUMN customer_id UUID,
  ADD CONSTRAINT checkout_sessions_customer_scope_fk
    FOREIGN KEY (customer_id, merchant_id, mode)
    REFERENCES public.customers (id, merchant_id, mode)
    ON DELETE RESTRICT;

CREATE INDEX payments_customer_created_idx
  ON public.payments (
    merchant_id, mode, customer_id, created_at DESC, id DESC
  )
  WHERE customer_id IS NOT NULL;

CREATE INDEX checkout_sessions_customer_idx
  ON public.checkout_sessions (merchant_id, mode, customer_id)
  WHERE customer_id IS NOT NULL;

CREATE FUNCTION public.customers_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF (NEW.id, NEW.merchant_id, NEW.mode, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.merchant_id, OLD.mode, OLD.created_at) THEN
    RAISE EXCEPTION 'Customer identity and scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.anonymized_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Anonymized customer records are immutable'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER customers_preserve_identity
BEFORE UPDATE ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.customers_preserve_identity();