ALTER TABLE public.payment_provider_callbacks
  ADD COLUMN normalized_payload JSONB,
  ADD COLUMN body_sha256 TEXT,
  ADD COLUMN body_bytes INTEGER,
  ALTER COLUMN raw_body SET DEFAULT '',

  ADD CONSTRAINT payment_provider_callbacks_body_metadata_check
  CHECK (
    (body_sha256 IS NULL AND body_bytes IS NULL)
    OR (
      body_sha256 IS NOT NULL
      AND body_bytes IS NOT NULL
      AND body_sha256 ~ '^[0-9a-f]{64}$'
      AND body_bytes >= 0
    )
  ),

  ADD CONSTRAINT payment_provider_callbacks_normalized_payload_check
  CHECK (
    normalized_payload IS NULL
    OR (
      signature_valid
      AND body_sha256 IS NOT NULL
      AND jsonb_typeof(normalized_payload) = 'object'
    ) IS TRUE
  ),

  ADD CONSTRAINT payment_provider_callbacks_body_storage_check
  CHECK (
    body_sha256 IS NULL
    OR (
      raw_body = ''
      AND headers = '{}'::jsonb
      AND (
        normalized_payload IS NOT NULL
        OR processed_at IS NOT NULL
      )
    ) IS TRUE
  );

COMMENT ON COLUMN public.payment_provider_callbacks.normalized_payload IS
  'Authenticated normalized payment callback. Validated against the shared callback contract.';

COMMENT ON COLUMN public.payment_provider_callbacks.body_sha256 IS
  'SHA-256 of the original request body; request content is not retained for new-format records.';

COMMENT ON COLUMN public.payment_provider_callbacks.body_bytes IS
  'Original request body size in bytes.';

COMMENT ON COLUMN public.payment_provider_callbacks.raw_body IS
  'Legacy callback storage. New-format records use an empty string.';