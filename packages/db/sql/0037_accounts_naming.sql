-- Apply through the transactional migration runner before the renamed code.
-- Preserve all rows, IDs, foreign keys, request hashes and encrypted RIBs.
LOCK TABLE public.bank_accounts, public.bank_account_verifications, public.payouts
  IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.bank_accounts RENAME TO accounts;
ALTER TABLE public.bank_account_verifications RENAME TO account_verifications;
ALTER TABLE public.account_verifications RENAME COLUMN bank_account_id TO account_id;
ALTER TABLE public.payouts RENAME COLUMN bank_account_id TO account_id;
ALTER TABLE public.payouts RENAME COLUMN bank_verification_id TO account_verification_id;
ALTER TYPE public.bank_verification_method RENAME TO account_verification_method;

ALTER FUNCTION public.bank_accounts_preserve_identity() RENAME TO accounts_preserve_identity;
ALTER FUNCTION public.bank_verifications_preserve_dispatch() RENAME TO account_verifications_preserve_dispatch;
ALTER TRIGGER bank_accounts_preserve_identity ON public.accounts
  RENAME TO accounts_preserve_identity;
ALTER TRIGGER bank_verifications_preserve_dispatch ON public.account_verifications
  RENAME TO account_verifications_preserve_dispatch;

-- PostgreSQL tracks table/column dependencies, but PL/pgSQL function bodies
-- contain SQL text. Refresh these guards in place to keep trigger dependencies.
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
        'payouts_preserve_intent'
      ]::TEXT[])
  LOOP
    definition := pg_get_functiondef(target.oid);
    definition := regexp_replace(definition, '\mbank_account_verifications\M', 'account_verifications', 'g');
    definition := regexp_replace(definition, '\mbank_accounts\M', 'accounts', 'g');
    definition := regexp_replace(definition, '\mbank_account_id\M', 'account_id', 'g');
    definition := regexp_replace(definition, '\mbank_verification_id\M', 'account_verification_id', 'g');
    EXECUTE definition;
  END LOOP;
END;
$refresh$;

-- Constraint-backed indexes follow their constraint rename. Rename the other
-- indexes separately after constraints so each object is changed exactly once.
DO $names$
DECLARE
  target RECORD;
  renamed TEXT;
BEGIN
  FOR target IN
    SELECT conrelid, conname
    FROM pg_constraint
    WHERE conrelid IN (
      'public.accounts'::regclass,
      'public.account_verifications'::regclass,
      'public.payouts'::regclass
    )
      AND (conname LIKE '%bank_account%' OR conname LIKE '%bank_verification%')
  LOOP
    renamed := replace(replace(target.conname, 'bank_account', 'account'), 'bank_verification', 'account_verification');
    EXECUTE format('ALTER TABLE %s RENAME CONSTRAINT %I TO %I', target.conrelid::regclass, target.conname, renamed);
  END LOOP;

  FOR target IN
    SELECT indexrelid, index_class.relname
    FROM pg_index
    JOIN pg_class AS index_class ON index_class.oid = indexrelid
    WHERE indrelid IN (
      'public.accounts'::regclass,
      'public.account_verifications'::regclass,
      'public.payouts'::regclass
    )
      AND (index_class.relname LIKE '%bank_account%' OR index_class.relname LIKE '%bank_verification%')
  LOOP
    renamed := replace(replace(target.relname, 'bank_account', 'account'), 'bank_verification', 'account_verification');
    EXECUTE format('ALTER INDEX %s RENAME TO %I', target.indexrelid::regclass, renamed);
  END LOOP;
END;
$names$;

COMMENT ON COLUMN public.accounts.verified IS
  '@deprecated Legacy flag only. Payout eligibility requires a matching payment provider/mode account_verifications result and an active account.';
