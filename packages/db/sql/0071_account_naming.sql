-- Rename partner openings while retaining rows, grants and structural dependencies.
LOCK TABLE public.business_accounts IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.business_accounts RENAME TO main_account_openings;

ALTER TYPE public.business_account_status RENAME TO main_account_opening_status;

-- PostgreSQL updates structural dependencies, but function bodies retain SQL text.
DO $refresh$
DECLARE
  definition TEXT;
BEGIN
  definition := pg_catalog.pg_get_functiondef(
    'public.wallet_effective_limits(uuid)'::pg_catalog.regprocedure
  );
  definition := regexp_replace(
    definition, '\mpublic\.business_accounts\M', 'public.main_account_openings', 'g'
  );
  EXECUTE replace(definition, 'Business account limits', 'Main account limits');

  definition := pg_catalog.pg_get_functiondef(
    'public.business_accounts_guard_lifecycle()'::pg_catalog.regprocedure
  );
  definition := replace(definition, 'Business accounts', 'Main account openings');
  definition := replace(definition, 'business accounts', 'Main account openings');
  EXECUTE regexp_replace(definition, '[Bb]usiness account', 'Main account', 'g');
END;
$refresh$;

ALTER FUNCTION public.business_accounts_guard_lifecycle()
  RENAME TO main_account_openings_guard_lifecycle;

ALTER TRIGGER business_accounts_guard_lifecycle ON public.main_account_openings
  RENAME TO main_account_openings_guard_lifecycle;

ALTER TRIGGER business_accounts_no_delete ON public.main_account_openings
  RENAME TO main_account_openings_no_delete;

ALTER TRIGGER business_accounts_no_truncate ON public.main_account_openings
  RENAME TO main_account_openings_no_truncate;

-- Renaming primary/unique constraints also renames their backing indexes.
ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_pkey
  TO main_account_openings_pkey;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_application_id_key
  TO main_account_openings_application_id_key;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_provider_reference_key
  TO main_account_openings_provider_reference_key;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_scope_key
  TO main_account_openings_scope_key;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_wallet_id_key
  TO main_account_openings_wallet_id_key;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_currency_check
  TO main_account_openings_currency_check;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_provider_reference_check
  TO main_account_openings_provider_reference_check;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_rib_suffix_check
  TO main_account_openings_rib_suffix_check;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_state_check
  TO main_account_openings_state_check;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_timestamps_check
  TO main_account_openings_timestamps_check;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_application_fk
  TO main_account_openings_application_fk;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_limit_profile_fk
  TO main_account_openings_limit_profile_fk;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_merchant_id_fkey
  TO main_account_openings_merchant_id_fkey;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_payment_provider_id_fkey
  TO main_account_openings_payment_provider_id_fkey;

ALTER TABLE public.main_account_openings
  RENAME CONSTRAINT business_accounts_wallet_fk
  TO main_account_openings_wallet_fk;

-- Rename standalone indexes without rebuilding them.
ALTER INDEX public.business_accounts_one_current_idx
  RENAME TO main_account_openings_one_current_idx;

ALTER INDEX public.business_accounts_opening_idx
  RENAME TO main_account_openings_opening_idx;

COMMENT ON TABLE public.account_applications IS
  'Account onboarding attempts with a partner. No identity documents, scans or raw provider payloads are stored.';

COMMENT ON TABLE public.account_limit_profiles IS
  'Provider-specific account limits shared by Main and its pots.';

-- Fail the migration rather than leave a stale name in a catalog object or body.
DO $verify$
DECLARE
  stale TEXT;
BEGIN
  SELECT string_agg(name, ', ' ORDER BY name) INTO stale
  FROM (
    SELECT c.relname::TEXT AS name
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname LIKE 'business\_account%'
    UNION ALL
    SELECT con.conname::TEXT
    FROM pg_catalog.pg_constraint AS con
    JOIN pg_catalog.pg_namespace AS n ON n.oid = con.connamespace
    WHERE n.nspname = 'public' AND con.conname LIKE 'business\_account%'
    UNION ALL
    SELECT t.tgname::TEXT
    FROM pg_catalog.pg_trigger AS t
    JOIN pg_catalog.pg_class AS c ON c.oid = t.tgrelid
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND t.tgname LIKE 'business\_account%'
    UNION ALL
    SELECT p.oid::pg_catalog.regprocedure::TEXT
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND (p.proname LIKE 'business\_account%' OR p.prosrc ~ '\mbusiness_account')
    UNION ALL
    SELECT t.typname::TEXT
    FROM pg_catalog.pg_type AS t
    JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname LIKE '%business\_account%'
  ) AS leftovers;

  IF stale IS NOT NULL THEN
    RAISE EXCEPTION 'Account naming left stale objects: %', stale;
  END IF;
END;
$verify$;
