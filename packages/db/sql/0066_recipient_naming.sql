-- Rename destinations while retaining rows and structural dependencies.
LOCK TABLE public.accounts, public.account_verifications, public.payouts,
  public.recipient_confirmation_challenges IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.accounts RENAME TO recipients;
ALTER TABLE public.account_verifications RENAME TO recipient_verifications;

ALTER TYPE public.account_verification_method
  RENAME TO recipient_verification_method;

ALTER TABLE public.recipient_verifications
  RENAME COLUMN account_id TO recipient_id;

ALTER TABLE public.payouts RENAME COLUMN account_id TO recipient_id;

ALTER TABLE public.payouts
  RENAME COLUMN account_verification_id TO recipient_verification_id;

-- PostgreSQL updates structural dependencies, but function bodies retain SQL text.
DO $refresh$
DECLARE
  target RECORD;
  definition TEXT;
BEGIN
  FOR target IN
    SELECT p.oid
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = ANY (ARRAY[
        'account_verifications_preserve_dispatch',
        'payouts_guard_eligibility',
        'payouts_preserve_intent',
        'recipient_challenges_guard_lifecycle',
        'recipient_challenges_check_confirmation'
      ]::TEXT[])
  LOOP
    definition := pg_catalog.pg_get_functiondef(target.oid);
    definition := regexp_replace(
      definition, '\mpublic\.accounts\M', 'public.recipients', 'g'
    );
    definition := regexp_replace(
      definition, '\maccount_verification_id\M', 'recipient_verification_id', 'g'
    );
    definition := regexp_replace(
      definition, '\maccount_id\M', 'recipient_id', 'g'
    );
    EXECUTE definition;
  END LOOP;
END;
$refresh$;

ALTER FUNCTION public.accounts_guard_recipient_lifecycle()
  RENAME TO recipients_guard_lifecycle;

ALTER FUNCTION public.account_verifications_preserve_dispatch()
  RENAME TO recipient_verifications_preserve_dispatch;

ALTER TRIGGER accounts_guard_recipient_lifecycle ON public.recipients
  RENAME TO recipients_guard_lifecycle;

ALTER TRIGGER account_verifications_preserve_dispatch ON public.recipient_verifications
  RENAME TO recipient_verifications_preserve_dispatch;

-- Renaming primary/unique constraints also renames their backing indexes.
ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_pkey
  TO recipients_pkey;

ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_id_merchant_key
  TO recipients_id_merchant_key;

ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_merchant_id_fkey
  TO recipients_merchant_id_fkey;

ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_default_requires_active
  TO recipients_default_requires_active;

ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_recipient_display_name_check
  TO recipients_display_name_check;

ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_recipient_ciphertext_check
  TO recipients_ciphertext_check;

ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_recipient_rib_suffix_check
  TO recipients_rib_suffix_check;

ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_recipient_timestamps_check
  TO recipients_timestamps_check;

ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_recipient_confirmation_check
  TO recipients_confirmation_check;

ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_recipient_confirmation_reference_check
  TO recipients_confirmation_reference_check;

ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_recipient_confirmation_fk
  TO recipients_confirmation_fk;

ALTER TABLE public.recipients
  RENAME CONSTRAINT accounts_recipient_confirmed_by_fkey
  TO recipients_confirmed_by_fkey;

ALTER TABLE public.recipient_verifications
  RENAME CONSTRAINT account_verifications_pkey
  TO recipient_verifications_pkey;

ALTER TABLE public.recipient_verifications
  RENAME CONSTRAINT account_verifications_payout_context_key
  TO recipient_verifications_payout_context_key;

ALTER TABLE public.recipient_verifications
  RENAME CONSTRAINT account_verifications_provider_reference_key
  TO recipient_verifications_provider_reference_key;

ALTER TABLE public.recipient_verifications
  RENAME CONSTRAINT account_verifications_account_owner_fk
  TO recipient_verifications_recipient_owner_fk;

ALTER TABLE public.recipient_verifications
  RENAME CONSTRAINT account_verifications_dispatch_payment_provider_fk
  TO recipient_verifications_dispatch_payment_provider_fk;

ALTER TABLE public.recipient_verifications
  RENAME CONSTRAINT account_verifications_payment_provider_id_fkey
  TO recipient_verifications_payment_provider_id_fkey;

ALTER TABLE public.recipient_verifications
  RENAME CONSTRAINT account_verifications_dispatch_context_check
  TO recipient_verifications_dispatch_context_check;

ALTER TABLE public.recipient_verifications
  RENAME CONSTRAINT account_verifications_reference_present
  TO recipient_verifications_reference_present;

ALTER TABLE public.payouts
  RENAME CONSTRAINT payouts_account_id_fkey
  TO payouts_recipient_id_fkey;

ALTER TABLE public.payouts
  RENAME CONSTRAINT payouts_account_owner_fk
  TO payouts_recipient_owner_fk;

ALTER TABLE public.payouts
  RENAME CONSTRAINT payouts_account_verification_context_fk
  TO payouts_recipient_verification_context_fk;

-- Rename standalone indexes without rebuilding them.
ALTER INDEX public.accounts_merchant_created_idx
  RENAME TO recipients_merchant_created_idx;

ALTER INDEX public.accounts_one_active_default_idx
  RENAME TO recipients_one_active_default_idx;

ALTER INDEX public.accounts_recipient_list_idx
  RENAME TO recipients_list_idx;

ALTER INDEX public.account_verifications_account_context_idx
  RENAME TO recipient_verifications_recipient_context_idx;

ALTER INDEX public.account_verifications_queued_idx
  RENAME TO recipient_verifications_queued_idx;

ALTER INDEX public.account_verifications_recovery_idx
  RENAME TO recipient_verifications_recovery_idx;

ALTER INDEX public.payouts_account_owner_idx
  RENAME TO payouts_recipient_owner_idx;