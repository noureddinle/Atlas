CREATE FUNCTION public.recipient_confirmation_hash(
  source_row public.accounts
)
RETURNS BYTEA
LANGUAGE sql
IMMUTABLE
STRICT
PARALLEL SAFE
AS $function$
  SELECT sha256(
    convert_to(
      jsonb_build_object(
        'id', (source_row).id,
        'merchant_id', (source_row).merchant_id,
        'display_name', (source_row).display_name,
        'holder_name', (source_row).holder_name,
        'bank_name', (source_row).bank_name,
        'rib_encrypted', encode((source_row).rib_encrypted, 'hex'),
        'rib_last4', (source_row).rib_last4
      )::text,
      'UTF8'
    )
  );
$function$;

COMMENT ON FUNCTION public.recipient_confirmation_hash(public.accounts) IS
  'Canonical SHA-256 fingerprint of recipient identity and destination details; excludes lifecycle timestamps and confirmation metadata.';