-- Coordinated schema/code rename. Apply with the transactional migration runner
-- before starting the renamed API and worker. Preserve IDs, ciphertext, routing,
-- audit rows and financial/idempotency fingerprints.
LOCK TABLE public.merchant_payment_provider_accounts,
  public.account_verifications,
  public.payments,
  public.payouts,
  public.refunds,
  public.settlements
  IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.merchant_payment_provider_accounts RENAME TO provider_accounts;
ALTER TABLE public.account_verifications
  RENAME COLUMN merchant_payment_provider_account_id TO provider_account_id;
ALTER TABLE public.payments
  RENAME COLUMN merchant_payment_provider_account_id TO provider_account_id;
ALTER TABLE public.payouts
  RENAME COLUMN merchant_payment_provider_account_id TO provider_account_id;
ALTER TABLE public.refunds
  RENAME COLUMN merchant_payment_provider_account_id TO provider_account_id;
ALTER TABLE public.settlements
  RENAME COLUMN merchant_payment_provider_account_id TO provider_account_id;

-- PostgreSQL updates structural dependencies on renamed tables/columns, but
-- PL/pgSQL bodies retain SQL text. Replace the affected guards in place so their
-- function OIDs, trigger bindings and privileges remain unchanged.
DO $refresh$
DECLARE
  target RECORD;
  definition TEXT;
BEGIN
  FOR target IN
    SELECT p.oid
    FROM pg_proc AS p
    JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND p.proname = ANY (ARRAY[
        'account_verifications_preserve_dispatch',
        'payments_preserve_request',
        'payouts_preserve_intent',
        'refunds_check_reservation',
        'refunds_preserve_request',
        'settlements_check_posting',
        'settlements_guard_confirmation'
      ]::TEXT[])
  LOOP
    definition := pg_get_functiondef(target.oid);
    definition := regexp_replace(definition, '\mmerchant_payment_provider_accounts\M', 'provider_accounts', 'g');
    definition := regexp_replace(definition, '\mmerchant_payment_provider_account_id\M', 'provider_account_id', 'g');
    EXECUTE definition;
  END LOOP;
END;
$refresh$;

-- Renaming constraints also renames their backing indexes. Handle standalone
-- indexes afterwards so every object is renamed once, without rebuilding it.
DO $names$
DECLARE
  target RECORD;
  renamed TEXT;
BEGIN
  FOR target IN
    SELECT conrelid, conname
    FROM pg_constraint
    WHERE conrelid IN (
      'public.provider_accounts'::regclass,
      'public.account_verifications'::regclass,
      'public.payments'::regclass,
      'public.payouts'::regclass,
      'public.refunds'::regclass,
      'public.settlements'::regclass
    )
      AND conname LIKE '%payment_provider_account%'
  LOOP
    renamed := replace(replace(target.conname,
      'merchant_payment_provider_accounts', 'provider_accounts'),
      'payment_provider_account', 'provider_account');
    EXECUTE format('ALTER TABLE %s RENAME CONSTRAINT %I TO %I',
      target.conrelid::regclass, target.conname, renamed);
  END LOOP;

  FOR target IN
    SELECT indexrelid, index_class.relname
    FROM pg_index
    JOIN pg_class AS index_class ON index_class.oid = indexrelid
    WHERE indrelid IN (
      'public.provider_accounts'::regclass,
      'public.account_verifications'::regclass,
      'public.payments'::regclass,
      'public.payouts'::regclass,
      'public.refunds'::regclass,
      'public.settlements'::regclass
    )
      AND index_class.relname LIKE '%payment_provider_account%'
  LOOP
    renamed := replace(replace(target.relname,
      'merchant_payment_provider_accounts', 'provider_accounts'),
      'payment_provider_account', 'provider_account');
    EXECUTE format('ALTER INDEX %s RENAME TO %I', target.indexrelid::regclass, renamed);
  END LOOP;
END;
$names$;
