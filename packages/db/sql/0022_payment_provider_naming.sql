-- Coordinated application/schema rename. Existing migration IDs, ledger entries,
-- account codes, request hashes, audit records and source tags remain unchanged.
LOCK TABLE public."account_balances",
    public."acquirer_callbacks",
    public."acquirers",
    public."api_keys",
    public."audit_logs",
    public."auth_sessions",
    public."auth_tokens",
    public."bank_account_verifications",
    public."bank_accounts",
    public."checkout_line_items",
    public."checkout_sessions",
    public."events",
    public."idempotency_keys",
    public."ledger_accounts",
    public."ledger_entries",
    public."ledger_transactions",
    public."merchant_acquirer_accounts",
    public."merchant_members",
    public."merchant_verifications",
    public."merchants",
    public."monitoring_alerts",
    public."onboarding_decisions",
    public."payment_events",
    public."payment_links",
    public."payments",
    public."payouts",
    public."reconciliation_runs",
    public."refunds",
    public."settlement_lines",
    public."settlements",
    public."users",
    public."wallet_tier_limits",
    public."wallets",
    public."webhook_deliveries",
    public."webhook_endpoints"
    IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public."acquirers" RENAME TO "payment_providers";
ALTER TABLE public."acquirer_callbacks" RENAME TO "payment_provider_callbacks";
ALTER TABLE public."merchant_acquirer_accounts" RENAME TO "merchant_payment_provider_accounts";
ALTER TABLE public."payment_provider_callbacks" RENAME COLUMN "acquirer_id" TO "payment_provider_id";
ALTER TABLE public."bank_account_verifications" RENAME COLUMN "acquirer_id" TO "payment_provider_id";
ALTER TABLE public."bank_account_verifications" RENAME COLUMN "merchant_acquirer_account_id" TO "merchant_payment_provider_account_id";
ALTER TABLE public."ledger_accounts" RENAME COLUMN "acquirer_id" TO "payment_provider_id";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME COLUMN "acquirer_id" TO "payment_provider_id";
ALTER TABLE public."merchant_verifications" RENAME COLUMN "acquirer_id" TO "payment_provider_id";
ALTER TABLE public."payments" RENAME COLUMN "acquirer_id" TO "payment_provider_id";
ALTER TABLE public."payments" RENAME COLUMN "acquirer_txn_id" TO "provider_transaction_reference";
ALTER TABLE public."payments" RENAME COLUMN "acquirer_auth_code" TO "provider_authorization_code";
ALTER TABLE public."payments" RENAME COLUMN "merchant_acquirer_account_id" TO "merchant_payment_provider_account_id";
ALTER TABLE public."payouts" RENAME COLUMN "partner_ref" TO "provider_transfer_reference";
ALTER TABLE public."payouts" RENAME COLUMN "acquirer_id" TO "payment_provider_id";
ALTER TABLE public."payouts" RENAME COLUMN "merchant_acquirer_account_id" TO "merchant_payment_provider_account_id";
ALTER TABLE public."reconciliation_runs" RENAME COLUMN "partner_id" TO "payment_provider_id";
ALTER TABLE public."reconciliation_runs" RENAME COLUMN "partner_reported_minor" TO "provider_reported_minor";
ALTER TABLE public."refunds" RENAME COLUMN "acquirer_ref" TO "provider_refund_reference";
ALTER TABLE public."refunds" RENAME COLUMN "acquirer_id" TO "payment_provider_id";
ALTER TABLE public."refunds" RENAME COLUMN "merchant_acquirer_account_id" TO "merchant_payment_provider_account_id";
ALTER TABLE public."settlement_lines" RENAME COLUMN "acquirer_txn_id" TO "provider_transaction_reference";
ALTER TABLE public."settlements" RENAME COLUMN "acquirer_id" TO "payment_provider_id";
ALTER TABLE public."settlements" RENAME COLUMN "merchant_acquirer_account_id" TO "merchant_payment_provider_account_id";
ALTER TABLE public."wallets" RENAME COLUMN "held_by" TO "payment_provider_id";
ALTER SEQUENCE public.acquirers_id_seq RENAME TO payment_providers_id_seq;

ALTER TYPE public.ledger_account_type RENAME VALUE 'partner_safeguard' TO 'safeguarding_asset';
ALTER TYPE public.ledger_account_type RENAME VALUE 'acquirer_receivable' TO 'payment_provider_receivable';
ALTER TYPE public.verification_method RENAME VALUE 'partner_kyc' TO 'provider_kyc';

ALTER FUNCTION public.ledger_check_partner_context() RENAME TO ledger_check_payment_provider_context;
ALTER FUNCTION public.ledger_require_safeguard_partner() RENAME TO ledger_require_safeguard_payment_provider;
ALTER FUNCTION public.wallet_preserve_partner() RENAME TO wallet_preserve_payment_provider;

-- PL/pgSQL stores SQL as text: table/column renames do not update its body.
-- Refresh these application functions in place so trigger OIDs/dependencies survive.
DO $refresh$
DECLARE
    target RECORD;
    rename RECORD;
    definition TEXT;
BEGIN
    FOR target IN
        SELECT p.oid
        FROM pg_proc AS p
        JOIN pg_namespace AS n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.prokind = 'f'
          AND p.proname = ANY (ARRAY[
              'bank_verifications_preserve_dispatch',
              'ledger_check_payment_provider_context',
              'ledger_require_safeguard_payment_provider',
              'payments_check_capture',
              'payments_preserve_request',
              'payouts_check_completion',
              'payouts_check_reservation',
              'payouts_guard_processing',
              'payouts_preserve_intent',
              'reconciliation_preserve_snapshot',
              'refunds_check_reservation',
              'refunds_preserve_request',
              'settlements_check_posting',
              'settlements_guard_confirmation',
              'wallet_preserve_payment_provider'
          ]::TEXT[])
    LOOP
        definition := pg_get_functiondef(target.oid);
        definition := replace(definition, '''partner:''', '''__durable_provider_namespace__:''');
        definition := replace(definition, '''partner_report''', '''provider_report'', ''partner_report''');
        FOR rename IN
            SELECT * FROM (VALUES
        ('merchant_acquirer_account_id', 'merchant_payment_provider_account_id'),
        ('merchant_acquirer_accounts', 'merchant_payment_provider_accounts'),
        ('acquirer_callbacks', 'payment_provider_callbacks'),
        ('acquirers', 'payment_providers'),
        ('acquirer_auth_code', 'provider_authorization_code'),
        ('acquirer_txn_id', 'provider_transaction_reference'),
        ('acquirer_ref', 'provider_refund_reference'),
        ('acquirer_id', 'payment_provider_id'),
        ('partner_reported_minor', 'provider_reported_minor'),
        ('partner_ref', 'provider_transfer_reference'),
        ('partner_id', 'payment_provider_id'),
        ('held_by', 'payment_provider_id'),
        ('partner_safeguard', 'safeguarding_asset'),
        ('acquirer_receivable', 'payment_provider_receivable'),
        ('partner_kyc', 'provider_kyc'),
        ('ledger_check_partner_context', 'ledger_check_payment_provider_context'),
        ('ledger_require_safeguard_partner', 'ledger_require_safeguard_payment_provider'),
        ('wallet_preserve_partner', 'wallet_preserve_payment_provider'),
        ('partner_count', 'payment_provider_count'),
        ('partner', 'payment_provider')
            ) AS names(old_name, new_name)
        LOOP
            definition := regexp_replace(
                definition, '\m' || rename.old_name || '\M', rename.new_name, 'g'
            );
        END LOOP;
        definition := replace(definition, '''__durable_provider_namespace__:''', '''partner:''');
        EXECUTE definition;
    END LOOP;
END;
$refresh$;

ALTER TABLE public."payment_provider_callbacks" RENAME CONSTRAINT "acquirer_callbacks_acquirer_id_dedupe_key_key" TO "payment_provider_callbacks_payment_provider_id_dedupe_key_key";
ALTER TABLE public."payment_provider_callbacks" RENAME CONSTRAINT "acquirer_callbacks_acquirer_id_fkey" TO "payment_provider_callbacks_payment_provider_id_fkey";
ALTER TABLE public."payment_provider_callbacks" RENAME CONSTRAINT "acquirer_callbacks_attempts_nonnegative" TO "payment_provider_callbacks_attempts_nonnegative";
ALTER TABLE public."payment_provider_callbacks" RENAME CONSTRAINT "acquirer_callbacks_payment_id_fkey" TO "payment_provider_callbacks_payment_id_fkey";
ALTER TABLE public."payment_provider_callbacks" RENAME CONSTRAINT "acquirer_callbacks_pkey" TO "payment_provider_callbacks_pkey";
ALTER TABLE public."payment_providers" RENAME CONSTRAINT "acquirers_code_key" TO "payment_providers_code_key";
ALTER TABLE public."payment_providers" RENAME CONSTRAINT "acquirers_pkey" TO "payment_providers_pkey";
ALTER TABLE public."bank_account_verifications" RENAME CONSTRAINT "bank_account_verifications_acquirer_id_fkey" TO "bank_account_verifications_payment_provider_id_fkey";
ALTER TABLE public."bank_account_verifications" RENAME CONSTRAINT "bank_verifications_dispatch_partner_fk" TO "bank_verifications_dispatch_payment_provider_fk";
ALTER TABLE public."ledger_accounts" RENAME CONSTRAINT "ledger_accounts_acquirer_id_fkey" TO "ledger_accounts_payment_provider_id_fkey";
ALTER TABLE public."ledger_accounts" RENAME CONSTRAINT "ledger_accounts_partner_context_key" TO "ledger_accounts_payment_provider_context_key";
ALTER TABLE public."ledger_accounts" RENAME CONSTRAINT "ledger_accounts_partner_scope" TO "ledger_accounts_payment_provider_scope";
ALTER TABLE public."ledger_entries" RENAME CONSTRAINT "ledger_entries_partner_context" TO "ledger_entries_payment_provider_context";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME CONSTRAINT "merchant_acquirer_accounts_acquirer_id_fkey" TO "merchant_payment_provider_accounts_payment_provider_id_fkey";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME CONSTRAINT "merchant_acquirer_accounts_merchant_id_acquirer_id_mode_key" TO "merchant_payment_provider_accounts_scope_key";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME CONSTRAINT "merchant_acquirer_accounts_merchant_id_fkey" TO "merchant_payment_provider_accounts_merchant_id_fkey";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME CONSTRAINT "merchant_acquirer_accounts_payout_context_key" TO "merchant_payment_provider_accounts_payout_context_key";
ALTER TABLE public."merchant_payment_provider_accounts" RENAME CONSTRAINT "merchant_acquirer_accounts_pkey" TO "merchant_payment_provider_accounts_pkey";
ALTER TABLE public."merchant_verifications" RENAME CONSTRAINT "merchant_verifications_acquirer_id_fkey" TO "merchant_verifications_payment_provider_id_fkey";
ALTER TABLE public."payments" RENAME CONSTRAINT "payments_acquirer_id_fkey" TO "payments_payment_provider_id_fkey";
ALTER TABLE public."payments" RENAME CONSTRAINT "payments_acquirer_id_order_ref_key" TO "payments_payment_provider_id_order_ref_key";
ALTER TABLE public."payments" RENAME CONSTRAINT "payments_partner_account_context_fk" TO "payments_payment_provider_account_context_fk";
ALTER TABLE public."payments" RENAME CONSTRAINT "payments_wallet_partner_context_fk" TO "payments_wallet_payment_provider_context_fk";
ALTER TABLE public."payouts" RENAME CONSTRAINT "payouts_acquirer_id_fkey" TO "payouts_payment_provider_id_fkey";
ALTER TABLE public."payouts" RENAME CONSTRAINT "payouts_partner_account_context_fk" TO "payouts_payment_provider_account_context_fk";
ALTER TABLE public."reconciliation_runs" RENAME CONSTRAINT "reconciliation_runs_partner_id_fkey" TO "reconciliation_runs_payment_provider_id_fkey";
ALTER TABLE public."settlements" RENAME CONSTRAINT "settlements_acquirer_id_fkey" TO "settlements_payment_provider_id_fkey";
ALTER TABLE public."settlements" RENAME CONSTRAINT "settlements_partner_account_context_fk" TO "settlements_payment_provider_account_context_fk";
ALTER TABLE public."settlements" RENAME CONSTRAINT "settlements_wallet_partner_context_fk" TO "settlements_wallet_payment_provider_context_fk";
ALTER TABLE public."wallets" RENAME CONSTRAINT "wallets_held_by_fkey" TO "wallets_payment_provider_id_fkey";
ALTER TABLE public."wallets" RENAME CONSTRAINT "wallets_payment_partner_context_key" TO "wallets_payment_payment_provider_context_key";
ALTER INDEX public."acquirer_callbacks_pending_idx" RENAME TO "payment_provider_callbacks_pending_idx";
ALTER INDEX public."payments_partner_transaction_key" RENAME TO "payments_payment_provider_transaction_key";
ALTER INDEX public."payouts_partner_transfer_ref_key" RENAME TO "payouts_payment_provider_transfer_ref_key";
ALTER INDEX public."reconciliation_runs_partner_scope_idx" RENAME TO "reconciliation_runs_payment_provider_scope_idx";
ALTER TRIGGER "ledger_accounts_require_safeguard_partner" ON public."ledger_accounts" RENAME TO "ledger_accounts_require_safeguard_payment_provider";
ALTER TRIGGER "ledger_entries_partner_context" ON public."ledger_entries" RENAME TO "ledger_entries_payment_provider_context";
ALTER TRIGGER "wallets_preserve_partner" ON public."wallets" RENAME TO "wallets_preserve_payment_provider";

-- Accept the current source name while retaining immutable historical outcomes.
ALTER TABLE public.payments DROP CONSTRAINT payments_outcome_source,
    ADD CONSTRAINT payments_outcome_source CHECK (
        outcome_source IS NULL OR outcome_source IN ('payment_provider_callback', 'acquirer_callback', 'reconciliation')
    );
COMMENT ON COLUMN public.bank_accounts.verified IS '@deprecated Legacy flag only. Payout eligibility requires a matching payment provider/mode bank_account_verifications result and an active account.';
