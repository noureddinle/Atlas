-- Replace previously retained unauthenticated content with technical metadata.
-- The raw_body column remains a provider payload only for verified callbacks;
-- rejected callbacks are terminal and store a digest/byte count in that column.
UPDATE public.acquirer_callbacks
SET raw_body = CASE
    -- Preserve an already-redacted summary during a rollback/reapply, or if
    -- the updated recorder ran before this migration. Only these two bounded
    -- technical fields can match; extra fields force fresh redaction.
    WHEN raw_body ~ '^\{[[:space:]]*"body_sha256"[[:space:]]*:[[:space:]]*"[a-f0-9]{64}"[[:space:]]*,[[:space:]]*"body_bytes"[[:space:]]*:[[:space:]]*(0|[1-9][0-9]*)[[:space:]]*\}$'
      THEN raw_body
    ELSE json_build_object(
      'body_sha256', encode(sha256(convert_to(raw_body, 'UTF8')), 'hex'),
      'body_bytes', octet_length(convert_to(raw_body, 'UTF8'))
    )::text
    END,
    headers = '{}'::jsonb
WHERE signature_valid = false;
