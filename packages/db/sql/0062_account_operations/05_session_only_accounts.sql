-- Account and pot management is session-only. Withdraw the pot API-key
-- permissions from existing keys; other granted permissions are unchanged.
-- Text comparisons avoid using enum labels added earlier in this transaction.
UPDATE public.api_keys
SET permissions = ARRAY(
  SELECT permission
  FROM unnest(permissions) WITH ORDINALITY AS granted(permission, position)
  WHERE permission::text NOT IN ('pots:read', 'pots:write')
  ORDER BY position
)
WHERE permissions::text[] && ARRAY['pots:read', 'pots:write'];

ALTER TABLE public.api_keys
  ADD CONSTRAINT api_keys_withdrawn_permissions_check CHECK (
    NOT (permissions::text[] && ARRAY['pots:read', 'pots:write'])
  );
