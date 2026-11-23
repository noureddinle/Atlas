-- Remove the development-only test/live partition. Rebuild development databases
-- before applying this schema; there is no conversion of existing business data.

DELETE FROM public.account_balances
WHERE account_id IN (SELECT id FROM public.ledger_accounts WHERE mode = 'test');
DELETE FROM public.ledger_accounts WHERE mode = 'test';
ALTER TABLE public.ledger_accounts DISABLE TRIGGER ledger_accounts_no_update;
UPDATE public.ledger_accounts SET code = regexp_replace(code, ':live$', '')
WHERE wallet_id IS NULL AND payment_provider_id IS NULL;
ALTER TABLE public.ledger_accounts ENABLE TRIGGER ledger_accounts_no_update;

LOCK TABLE
  public.account_verifications, public.api_keys, public.chat_runs,
  public.checkout_line_item_taxes, public.checkout_line_items, public.checkout_origins,
  public.checkout_sessions, public.customers, public.events, public.invoice_item_taxes,
  public.invoice_items, public.invoice_number_counters, public.invoice_payments,
  public.invoices, public.ledger_accounts, public.ledger_transactions,
  public.merchant_tax_settings, public.merchant_verifications, public.payment_links,
  public.payments, public.payouts, public.plans, public.product_prices, public.products,
  public.provider_accounts, public.reconciliation_runs, public.refunds, public.settlements,
  public.subscriptions, public.tax_rates, public.wallets, public.webhook_endpoints
  IN ACCESS EXCLUSIVE MODE;

DROP VIEW public.wallet_balances;

-- 1. Foreign keys that carry the partition.
ALTER TABLE public.account_verifications DROP CONSTRAINT account_verifications_dispatch_payment_provider_fk;
ALTER TABLE public.checkout_line_items
  DROP CONSTRAINT checkout_line_items_quote_fk,
  DROP CONSTRAINT checkout_line_items_tax_rate_fk;
ALTER TABLE public.checkout_line_item_taxes
  DROP CONSTRAINT checkout_line_item_taxes_item_fk,
  DROP CONSTRAINT checkout_line_item_taxes_rate_fk;
ALTER TABLE public.checkout_sessions
  DROP CONSTRAINT checkout_sessions_customer_scope_fk,
  DROP CONSTRAINT checkout_sessions_default_tax_rate_fk,
  DROP CONSTRAINT checkout_sessions_invoice_fk,
  DROP CONSTRAINT checkout_sessions_payment_wallet_fk,
  DROP CONSTRAINT checkout_sessions_wallet_context_fk;
ALTER TABLE public.invoice_items
  DROP CONSTRAINT invoice_items_invoice_fk,
  DROP CONSTRAINT invoice_items_price_fk,
  DROP CONSTRAINT invoice_items_tax_rate_fk;
ALTER TABLE public.invoice_item_taxes
  DROP CONSTRAINT invoice_item_taxes_item_fk,
  DROP CONSTRAINT invoice_item_taxes_rate_fk;
ALTER TABLE public.invoice_payments
  DROP CONSTRAINT invoice_payments_invoice_fk,
  DROP CONSTRAINT invoice_payments_payment_fk;
ALTER TABLE public.invoices
  DROP CONSTRAINT invoices_customer_fk,
  DROP CONSTRAINT invoices_default_tax_rate_fk,
  DROP CONSTRAINT invoices_subscription_fk,
  DROP CONSTRAINT invoices_subscription_price_fk;
ALTER TABLE public.ledger_accounts DROP CONSTRAINT ledger_accounts_wallet_context_fk;
ALTER TABLE public.merchant_tax_settings DROP CONSTRAINT merchant_tax_settings_default_rate_fk;
ALTER TABLE public.payment_links DROP CONSTRAINT payment_links_default_tax_rate_fk;
ALTER TABLE public.payments
  DROP CONSTRAINT payments_capture_context_fk,
  DROP CONSTRAINT payments_customer_scope_fk,
  DROP CONSTRAINT payments_invoice_fk,
  DROP CONSTRAINT payments_link_owner_context_fk,
  DROP CONSTRAINT payments_provider_account_context_fk,
  DROP CONSTRAINT payments_wallet_payment_provider_context_fk;
ALTER TABLE public.payouts
  DROP CONSTRAINT payouts_account_verification_context_fk,
  DROP CONSTRAINT payouts_completion_context_fk,
  DROP CONSTRAINT payouts_provider_account_context_fk,
  DROP CONSTRAINT payouts_reservation_context_fk,
  DROP CONSTRAINT payouts_wallet_context_fk;
ALTER TABLE public.plans DROP CONSTRAINT plans_product_fk;
ALTER TABLE public.product_prices
  DROP CONSTRAINT product_prices_plan_fk,
  DROP CONSTRAINT product_prices_product_scope_fk;
ALTER TABLE public.refunds
  DROP CONSTRAINT refunds_completion_context_fk,
  DROP CONSTRAINT refunds_payment_context_fk,
  DROP CONSTRAINT refunds_reservation_context_fk;
ALTER TABLE public.settlements
  DROP CONSTRAINT settlements_provider_account_context_fk,
  DROP CONSTRAINT settlements_wallet_payment_provider_context_fk;
ALTER TABLE public.subscriptions
  DROP CONSTRAINT subscriptions_customer_fk,
  DROP CONSTRAINT subscriptions_default_tax_rate_fk,
  DROP CONSTRAINT subscriptions_price_fk;

-- 2. Unique, primary-key and check constraints that carry the partition.
ALTER TABLE public.account_verifications
  DROP CONSTRAINT account_verifications_payout_context_key,
  DROP CONSTRAINT account_verifications_provider_reference_key;
ALTER TABLE public.checkout_line_items DROP CONSTRAINT checkout_line_items_tax_context_key;
ALTER TABLE public.checkout_origins
  DROP CONSTRAINT checkout_origins_scope_origin_key,
  DROP CONSTRAINT checkout_origins_live_https;
ALTER TABLE public.checkout_sessions DROP CONSTRAINT checkout_sessions_quote_context_key;
ALTER TABLE public.customers DROP CONSTRAINT customers_scope_key;
ALTER TABLE public.invoice_items DROP CONSTRAINT invoice_items_tax_context_key;
ALTER TABLE public.invoices DROP CONSTRAINT invoices_context_key;
ALTER TABLE public.ledger_accounts
  DROP CONSTRAINT ledger_accounts_payment_provider_context_key,
  DROP CONSTRAINT ledger_accounts_payment_provider_scope;
ALTER TABLE public.ledger_transactions
  DROP CONSTRAINT ledger_transactions_payment_context_key,
  DROP CONSTRAINT ledger_transactions_payout_context_key,
  DROP CONSTRAINT ledger_transactions_refund_context_key;
ALTER TABLE public.merchant_verifications DROP CONSTRAINT merchant_verifications_provider_reference_key;
ALTER TABLE public.payment_links DROP CONSTRAINT payment_links_owner_context_key;
ALTER TABLE public.payments
  DROP CONSTRAINT payments_checkout_wallet_key,
  DROP CONSTRAINT payments_invoice_context_key,
  DROP CONSTRAINT payments_refund_context_key;
ALTER TABLE public.plans DROP CONSTRAINT plans_context_key;
ALTER TABLE public.product_prices
  DROP CONSTRAINT product_prices_currency_context_key,
  DROP CONSTRAINT product_prices_scope_key;
ALTER TABLE public.products DROP CONSTRAINT products_scope_key;
ALTER TABLE public.provider_accounts
  DROP CONSTRAINT provider_accounts_payout_context_key,
  DROP CONSTRAINT provider_accounts_scope_key;
ALTER TABLE public.subscriptions DROP CONSTRAINT subscriptions_context_key;
ALTER TABLE public.tax_rates DROP CONSTRAINT tax_rates_scope_key;
ALTER TABLE public.wallets
  DROP CONSTRAINT wallets_id_merchant_mode_currency_key,
  DROP CONSTRAINT wallets_id_mode_currency_key,
  DROP CONSTRAINT wallets_merchant_id_mode_currency_key,
  DROP CONSTRAINT wallets_payment_payment_provider_context_key;
ALTER TABLE public.invoice_number_counters DROP CONSTRAINT invoice_number_counters_pkey;
ALTER TABLE public.merchant_tax_settings DROP CONSTRAINT merchant_tax_settings_pkey;

-- 3. Indexes that carry the partition.
DROP INDEX
  public.account_verifications_account_context_idx,
  public.api_keys_merchant_mode_created_idx,
  public.chat_runs_owner,
  public.checkout_line_items_tax_rate_idx,
  public.checkout_line_item_taxes_rate_idx,
  public.checkout_sessions_customer_idx,
  public.checkout_sessions_default_tax_rate_idx,
  public.customers_created_idx,
  public.customers_email_key,
  public.customers_phone_idx,
  public.invoices_created_idx,
  public.invoices_customer_created_idx,
  public.invoices_number_key,
  public.ledger_transactions_merchant_mode_posted_idx,
  public.merchant_verifications_merchant_mode_idx,
  public.payment_links_default_tax_rate_idx,
  public.payments_customer_created_idx,
  public.payments_merchant_mode_created_idx,
  public.payments_payment_provider_transaction_key,
  public.payments_request_idempotency_key,
  public.payouts_merchant_mode_requested_idx,
  public.payouts_payment_provider_transfer_ref_key,
  public.plans_product_created_idx,
  public.product_prices_plan_idx,
  public.product_prices_product_created_idx,
  public.products_created_idx,
  public.reconciliation_runs_legacy_day_key,
  public.reconciliation_runs_payment_provider_scope_idx,
  public.reconciliation_runs_request_key,
  public.refunds_merchant_mode_created_idx,
  public.refunds_payment_provider_reference_key,
  public.refunds_request_key,
  public.settlements_merchant_mode_created_idx,
  public.settlements_provider_reference_key,
  public.subscriptions_created_idx,
  public.subscriptions_customer_created_idx,
  public.subscriptions_default_tax_rate_idx,
  public.tax_rates_created_idx;

-- Superseded by the partition-free (merchant_id, created_at DESC, id DESC) page
-- index recreated below under the same name.
DROP INDEX public.payments_merchant_created_idx;

-- 4. The partition columns. No CASCADE: anything unexpected must stop the migration.
ALTER TABLE public.account_verifications DROP COLUMN mode;
ALTER TABLE public.api_keys DROP COLUMN mode;
ALTER TABLE public.chat_runs DROP COLUMN mode;
ALTER TABLE public.checkout_line_item_taxes DROP COLUMN mode;
ALTER TABLE public.checkout_line_items DROP COLUMN mode;
ALTER TABLE public.checkout_origins DROP COLUMN mode;
ALTER TABLE public.checkout_sessions DROP COLUMN mode;
ALTER TABLE public.customers DROP COLUMN mode;
ALTER TABLE public.events DROP COLUMN mode;
ALTER TABLE public.invoice_item_taxes DROP COLUMN mode;
ALTER TABLE public.invoice_items DROP COLUMN mode;
ALTER TABLE public.invoice_number_counters DROP COLUMN mode;
ALTER TABLE public.invoice_payments DROP COLUMN mode;
ALTER TABLE public.invoices DROP COLUMN mode;
ALTER TABLE public.ledger_accounts DROP COLUMN mode;
ALTER TABLE public.ledger_transactions DROP COLUMN mode;
ALTER TABLE public.merchant_tax_settings DROP COLUMN mode;
ALTER TABLE public.merchant_verifications DROP COLUMN mode;
ALTER TABLE public.payment_links DROP COLUMN mode;
ALTER TABLE public.payments DROP COLUMN mode;
ALTER TABLE public.payouts DROP COLUMN mode;
ALTER TABLE public.plans DROP COLUMN mode;
ALTER TABLE public.product_prices DROP COLUMN mode;
ALTER TABLE public.products DROP COLUMN mode;
ALTER TABLE public.provider_accounts DROP COLUMN mode;
ALTER TABLE public.reconciliation_runs DROP COLUMN mode;
ALTER TABLE public.refunds DROP COLUMN mode;
ALTER TABLE public.settlements DROP COLUMN mode;
ALTER TABLE public.subscriptions DROP COLUMN mode;
ALTER TABLE public.tax_rates DROP COLUMN mode;
ALTER TABLE public.wallets DROP COLUMN mode;
ALTER TABLE public.webhook_endpoints DROP COLUMN mode;

-- 5. Primary keys and unique context keys (foreign-key targets first).
ALTER TABLE public.invoice_number_counters ADD CONSTRAINT invoice_number_counters_pkey PRIMARY KEY (merchant_id);
ALTER TABLE public.merchant_tax_settings ADD CONSTRAINT merchant_tax_settings_pkey PRIMARY KEY (merchant_id);

ALTER TABLE public.wallets
  ADD CONSTRAINT wallets_merchant_id_currency_key UNIQUE (merchant_id, currency),
  ADD CONSTRAINT wallets_id_merchant_currency_key UNIQUE (id, merchant_id, currency),
  ADD CONSTRAINT wallets_id_currency_key UNIQUE (id, currency),
  ADD CONSTRAINT wallets_payment_payment_provider_context_key
    UNIQUE (id, merchant_id, currency, payment_provider_id);
ALTER TABLE public.provider_accounts
  ADD CONSTRAINT provider_accounts_scope_key UNIQUE (merchant_id, payment_provider_id),
  ADD CONSTRAINT provider_accounts_payout_context_key UNIQUE (id, merchant_id, payment_provider_id);
ALTER TABLE public.account_verifications
  ADD CONSTRAINT account_verifications_payout_context_key
    UNIQUE (id, account_id, merchant_id, payment_provider_id),
  ADD CONSTRAINT account_verifications_provider_reference_key
    UNIQUE (payment_provider_id, provider_reference);
ALTER TABLE public.merchant_verifications
  ADD CONSTRAINT merchant_verifications_provider_reference_key
    UNIQUE (payment_provider_id, provider_reference);
ALTER TABLE public.customers ADD CONSTRAINT customers_scope_key UNIQUE (id, merchant_id);
ALTER TABLE public.tax_rates ADD CONSTRAINT tax_rates_scope_key UNIQUE (id, merchant_id);
ALTER TABLE public.products ADD CONSTRAINT products_scope_key UNIQUE (id, merchant_id);
ALTER TABLE public.plans ADD CONSTRAINT plans_context_key UNIQUE (id, product_id, merchant_id);
ALTER TABLE public.product_prices
  ADD CONSTRAINT product_prices_scope_key UNIQUE (id, merchant_id),
  ADD CONSTRAINT product_prices_currency_context_key UNIQUE (id, merchant_id, currency);
ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_context_key UNIQUE (id, merchant_id, customer_id, currency);
ALTER TABLE public.invoices ADD CONSTRAINT invoices_context_key UNIQUE (id, merchant_id, currency);
ALTER TABLE public.invoice_items
  ADD CONSTRAINT invoice_items_tax_context_key UNIQUE (id, invoice_id, merchant_id, currency);
ALTER TABLE public.payment_links
  ADD CONSTRAINT payment_links_owner_context_key UNIQUE (id, merchant_id, currency);
ALTER TABLE public.ledger_transactions
  ADD CONSTRAINT ledger_transactions_payment_context_key UNIQUE (id, merchant_id, payment_id),
  ADD CONSTRAINT ledger_transactions_payout_context_key UNIQUE (id, merchant_id, payout_id),
  ADD CONSTRAINT ledger_transactions_refund_context_key
    UNIQUE (id, merchant_id, payment_id, refund_id);
ALTER TABLE public.payments
  ADD CONSTRAINT payments_checkout_wallet_key UNIQUE (id, merchant_id, currency, wallet_id),
  ADD CONSTRAINT payments_invoice_context_key UNIQUE (id, merchant_id, currency),
  ADD CONSTRAINT payments_refund_context_key
    UNIQUE (id, merchant_id, currency, payment_provider_id, wallet_id, provider_account_id);
ALTER TABLE public.checkout_sessions
  ADD CONSTRAINT checkout_sessions_quote_context_key UNIQUE (id, merchant_id, currency);
ALTER TABLE public.checkout_line_items
  ADD CONSTRAINT checkout_line_items_tax_context_key
    UNIQUE (id, checkout_session_id, merchant_id, currency);
ALTER TABLE public.checkout_origins
  ADD CONSTRAINT checkout_origins_scope_origin_key UNIQUE (merchant_id, origin),
  -- The former live rule applies to every merchant origin.
  ADD CONSTRAINT checkout_origins_https CHECK (origin LIKE 'https://%');

-- Payment-provider ledger accounts: provider binding is validated for every row.
-- Historical codes keep their former partition segment; ledger accounts are
-- insert-only, so the exact partition-free format is enforced for new rows.
ALTER TABLE public.ledger_accounts
  ADD CONSTRAINT ledger_accounts_payment_provider_context_key
    UNIQUE (payment_provider_id, currency, type),
  ADD CONSTRAINT ledger_accounts_payment_provider_scope CHECK (
    payment_provider_id IS NULL OR (
      type IN ('safeguarding_asset', 'payment_provider_receivable')
      AND wallet_id IS NULL
      AND normal_balance = 'debit'
      AND NOT allow_negative
      AND starts_with(
        code,
        'partner:' || payment_provider_id::text || ':'
          || CASE WHEN type = 'safeguarding_asset' THEN 'safeguard' ELSE 'receivable' END || ':'
      )
      AND right(code, 4) = ':' || currency::text
    )
  );
ALTER TABLE public.ledger_accounts
  ADD CONSTRAINT ledger_accounts_payment_provider_code CHECK (
    payment_provider_id IS NULL
    OR code = 'partner:' || payment_provider_id::text || ':'
      || CASE WHEN type = 'safeguarding_asset' THEN 'safeguard' ELSE 'receivable' END || ':'
      || currency::text
  ) NOT VALID;

-- Platform accounts are identified by type and currency, never by code.
CREATE UNIQUE INDEX ledger_accounts_platform_scope_key
  ON public.ledger_accounts (type, currency)
  WHERE wallet_id IS NULL AND payment_provider_id IS NULL;

-- 6. Foreign keys without the partition.
ALTER TABLE public.ledger_accounts
  ADD CONSTRAINT ledger_accounts_wallet_context_fk
    FOREIGN KEY (wallet_id, currency) REFERENCES public.wallets (id, currency);
ALTER TABLE public.account_verifications
  ADD CONSTRAINT account_verifications_dispatch_payment_provider_fk
    FOREIGN KEY (provider_account_id, merchant_id, payment_provider_id)
    REFERENCES public.provider_accounts (id, merchant_id, payment_provider_id);
ALTER TABLE public.plans
  ADD CONSTRAINT plans_product_fk
    FOREIGN KEY (product_id, merchant_id) REFERENCES public.products (id, merchant_id)
    ON DELETE RESTRICT;
ALTER TABLE public.product_prices
  ADD CONSTRAINT product_prices_product_scope_fk
    FOREIGN KEY (product_id, merchant_id) REFERENCES public.products (id, merchant_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT product_prices_plan_fk
    FOREIGN KEY (plan_id, product_id, merchant_id)
    REFERENCES public.plans (id, product_id, merchant_id) ON DELETE RESTRICT;
ALTER TABLE public.merchant_tax_settings
  ADD CONSTRAINT merchant_tax_settings_default_rate_fk
    FOREIGN KEY (default_tax_rate_id, merchant_id) REFERENCES public.tax_rates (id, merchant_id)
    ON DELETE RESTRICT;
ALTER TABLE public.payment_links
  ADD CONSTRAINT payment_links_default_tax_rate_fk
    FOREIGN KEY (default_tax_rate_id, merchant_id) REFERENCES public.tax_rates (id, merchant_id)
    ON DELETE RESTRICT;
ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_customer_fk
    FOREIGN KEY (customer_id, merchant_id) REFERENCES public.customers (id, merchant_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT subscriptions_default_tax_rate_fk
    FOREIGN KEY (default_tax_rate_id, merchant_id) REFERENCES public.tax_rates (id, merchant_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT subscriptions_price_fk
    FOREIGN KEY (price_id, merchant_id, currency)
    REFERENCES public.product_prices (id, merchant_id, currency) ON DELETE RESTRICT;
ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_customer_fk
    FOREIGN KEY (customer_id, merchant_id) REFERENCES public.customers (id, merchant_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT invoices_default_tax_rate_fk
    FOREIGN KEY (default_tax_rate_id, merchant_id) REFERENCES public.tax_rates (id, merchant_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT invoices_subscription_fk
    FOREIGN KEY (subscription_id, merchant_id, customer_id, currency)
    REFERENCES public.subscriptions (id, merchant_id, customer_id, currency) ON DELETE RESTRICT,
  ADD CONSTRAINT invoices_subscription_price_fk
    FOREIGN KEY (subscription_price_id, merchant_id, currency)
    REFERENCES public.product_prices (id, merchant_id, currency) ON DELETE RESTRICT;
ALTER TABLE public.invoice_items
  ADD CONSTRAINT invoice_items_invoice_fk
    FOREIGN KEY (invoice_id, merchant_id, currency)
    REFERENCES public.invoices (id, merchant_id, currency) ON DELETE RESTRICT,
  ADD CONSTRAINT invoice_items_price_fk
    FOREIGN KEY (price_id, merchant_id, currency)
    REFERENCES public.product_prices (id, merchant_id, currency) ON DELETE RESTRICT,
  ADD CONSTRAINT invoice_items_tax_rate_fk
    FOREIGN KEY (tax_rate_id, merchant_id) REFERENCES public.tax_rates (id, merchant_id)
    ON DELETE RESTRICT;
ALTER TABLE public.invoice_item_taxes
  ADD CONSTRAINT invoice_item_taxes_item_fk
    FOREIGN KEY (invoice_item_id, invoice_id, merchant_id, currency)
    REFERENCES public.invoice_items (id, invoice_id, merchant_id, currency) ON DELETE RESTRICT,
  ADD CONSTRAINT invoice_item_taxes_rate_fk
    FOREIGN KEY (tax_rate_id, merchant_id) REFERENCES public.tax_rates (id, merchant_id)
    ON DELETE RESTRICT;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_wallet_payment_provider_context_fk
    FOREIGN KEY (wallet_id, merchant_id, currency, payment_provider_id)
    REFERENCES public.wallets (id, merchant_id, currency, payment_provider_id),
  ADD CONSTRAINT payments_provider_account_context_fk
    FOREIGN KEY (provider_account_id, merchant_id, payment_provider_id)
    REFERENCES public.provider_accounts (id, merchant_id, payment_provider_id),
  ADD CONSTRAINT payments_link_owner_context_fk
    FOREIGN KEY (payment_link_id, merchant_id, currency)
    REFERENCES public.payment_links (id, merchant_id, currency),
  ADD CONSTRAINT payments_customer_scope_fk
    FOREIGN KEY (customer_id, merchant_id) REFERENCES public.customers (id, merchant_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT payments_invoice_fk
    FOREIGN KEY (invoice_id, merchant_id, currency)
    REFERENCES public.invoices (id, merchant_id, currency) ON DELETE RESTRICT,
  ADD CONSTRAINT payments_capture_context_fk
    FOREIGN KEY (capture_transaction_id, merchant_id, id)
    REFERENCES public.ledger_transactions (id, merchant_id, payment_id)
    DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE public.invoice_payments
  ADD CONSTRAINT invoice_payments_invoice_fk
    FOREIGN KEY (invoice_id, merchant_id, currency)
    REFERENCES public.invoices (id, merchant_id, currency) ON DELETE RESTRICT,
  ADD CONSTRAINT invoice_payments_payment_fk
    FOREIGN KEY (payment_id, merchant_id, currency)
    REFERENCES public.payments (id, merchant_id, currency) ON DELETE RESTRICT;
ALTER TABLE public.checkout_sessions
  ADD CONSTRAINT checkout_sessions_wallet_context_fk
    FOREIGN KEY (wallet_id, merchant_id, currency)
    REFERENCES public.wallets (id, merchant_id, currency),
  ADD CONSTRAINT checkout_sessions_payment_wallet_fk
    FOREIGN KEY (payment_id, merchant_id, currency, wallet_id)
    REFERENCES public.payments (id, merchant_id, currency, wallet_id),
  ADD CONSTRAINT checkout_sessions_customer_scope_fk
    FOREIGN KEY (customer_id, merchant_id) REFERENCES public.customers (id, merchant_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT checkout_sessions_default_tax_rate_fk
    FOREIGN KEY (default_tax_rate_id, merchant_id) REFERENCES public.tax_rates (id, merchant_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT checkout_sessions_invoice_fk
    FOREIGN KEY (invoice_id, merchant_id, currency)
    REFERENCES public.invoices (id, merchant_id, currency) ON DELETE RESTRICT;
ALTER TABLE public.checkout_line_items
  ADD CONSTRAINT checkout_line_items_quote_fk
    FOREIGN KEY (checkout_session_id, merchant_id, currency)
    REFERENCES public.checkout_sessions (id, merchant_id, currency) ON DELETE CASCADE,
  ADD CONSTRAINT checkout_line_items_tax_rate_fk
    FOREIGN KEY (tax_rate_id, merchant_id) REFERENCES public.tax_rates (id, merchant_id)
    ON DELETE RESTRICT;
ALTER TABLE public.checkout_line_item_taxes
  ADD CONSTRAINT checkout_line_item_taxes_item_fk
    FOREIGN KEY (checkout_line_item_id, checkout_session_id, merchant_id, currency)
    REFERENCES public.checkout_line_items (id, checkout_session_id, merchant_id, currency)
    ON DELETE RESTRICT,
  ADD CONSTRAINT checkout_line_item_taxes_rate_fk
    FOREIGN KEY (tax_rate_id, merchant_id) REFERENCES public.tax_rates (id, merchant_id)
    ON DELETE RESTRICT;
ALTER TABLE public.payouts
  ADD CONSTRAINT payouts_wallet_context_fk
    FOREIGN KEY (wallet_id, merchant_id, currency)
    REFERENCES public.wallets (id, merchant_id, currency),
  ADD CONSTRAINT payouts_provider_account_context_fk
    FOREIGN KEY (provider_account_id, merchant_id, payment_provider_id)
    REFERENCES public.provider_accounts (id, merchant_id, payment_provider_id),
  ADD CONSTRAINT payouts_account_verification_context_fk
    FOREIGN KEY (account_verification_id, account_id, merchant_id, payment_provider_id)
    REFERENCES public.account_verifications (id, account_id, merchant_id, payment_provider_id),
  ADD CONSTRAINT payouts_reservation_context_fk
    FOREIGN KEY (reservation_transaction_id, merchant_id, id)
    REFERENCES public.ledger_transactions (id, merchant_id, payout_id)
    DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT payouts_completion_context_fk
    FOREIGN KEY (completion_transaction_id, merchant_id, id)
    REFERENCES public.ledger_transactions (id, merchant_id, payout_id)
    DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE public.refunds
  ADD CONSTRAINT refunds_payment_context_fk
    FOREIGN KEY (payment_id, merchant_id, currency, payment_provider_id, wallet_id, provider_account_id)
    REFERENCES public.payments (id, merchant_id, currency, payment_provider_id, wallet_id, provider_account_id),
  ADD CONSTRAINT refunds_reservation_context_fk
    FOREIGN KEY (reservation_transaction_id, merchant_id, payment_id, id)
    REFERENCES public.ledger_transactions (id, merchant_id, payment_id, refund_id)
    DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT refunds_completion_context_fk
    FOREIGN KEY (completion_transaction_id, merchant_id, payment_id, id)
    REFERENCES public.ledger_transactions (id, merchant_id, payment_id, refund_id)
    DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE public.settlements
  ADD CONSTRAINT settlements_wallet_payment_provider_context_fk
    FOREIGN KEY (wallet_id, merchant_id, currency, payment_provider_id)
    REFERENCES public.wallets (id, merchant_id, currency, payment_provider_id),
  ADD CONSTRAINT settlements_provider_account_context_fk
    FOREIGN KEY (provider_account_id, merchant_id, payment_provider_id)
    REFERENCES public.provider_accounts (id, merchant_id, payment_provider_id);

-- 7. Lookup and uniqueness indexes without the partition.
CREATE INDEX account_verifications_account_context_idx ON public.account_verifications
  (account_id, merchant_id, payment_provider_id, created_at DESC, id DESC);
CREATE INDEX api_keys_merchant_created_idx ON public.api_keys (merchant_id, created_at DESC, id DESC);
CREATE INDEX chat_runs_owner ON public.chat_runs (merchant_id, user_id, id);
CREATE INDEX checkout_line_items_tax_rate_idx ON public.checkout_line_items (tax_rate_id, merchant_id)
  WHERE tax_rate_id IS NOT NULL;
CREATE INDEX checkout_line_item_taxes_rate_idx ON public.checkout_line_item_taxes (tax_rate_id, merchant_id);
CREATE INDEX checkout_sessions_customer_idx ON public.checkout_sessions (merchant_id, customer_id)
  WHERE customer_id IS NOT NULL;
CREATE INDEX checkout_sessions_default_tax_rate_idx ON public.checkout_sessions
  (default_tax_rate_id, merchant_id) WHERE default_tax_rate_id IS NOT NULL;
CREATE INDEX customers_created_idx ON public.customers (merchant_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX customers_email_key ON public.customers (merchant_id, email_index)
  WHERE email_index IS NOT NULL;
CREATE INDEX customers_phone_idx ON public.customers (merchant_id, phone_index)
  WHERE phone_index IS NOT NULL;
CREATE INDEX invoices_created_idx ON public.invoices (merchant_id, created_at DESC, id DESC);
CREATE INDEX invoices_customer_created_idx ON public.invoices
  (merchant_id, customer_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX invoices_number_key ON public.invoices (merchant_id, number)
  WHERE number IS NOT NULL;
CREATE INDEX ledger_transactions_merchant_posted_idx ON public.ledger_transactions
  (merchant_id, posted_at DESC, id DESC);
CREATE INDEX merchant_verifications_merchant_created_idx ON public.merchant_verifications
  (merchant_id, created_at DESC, id DESC);
CREATE INDEX payment_links_default_tax_rate_idx ON public.payment_links
  (default_tax_rate_id, merchant_id) WHERE default_tax_rate_id IS NOT NULL;
CREATE INDEX payments_customer_created_idx ON public.payments
  (merchant_id, customer_id, created_at DESC, id DESC) WHERE customer_id IS NOT NULL;
CREATE INDEX payments_merchant_created_idx ON public.payments (merchant_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX payments_payment_provider_transaction_key ON public.payments
  (payment_provider_id, provider_transaction_reference)
  WHERE request_hash IS NOT NULL AND provider_transaction_reference IS NOT NULL;
CREATE UNIQUE INDEX payments_request_idempotency_key ON public.payments (merchant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX payouts_merchant_requested_idx ON public.payouts (merchant_id, requested_at DESC, id DESC);
CREATE UNIQUE INDEX payouts_payment_provider_transfer_ref_key ON public.payouts
  (payment_provider_id, provider_transfer_reference)
  WHERE request_hash IS NOT NULL AND provider_transfer_reference IS NOT NULL;
CREATE INDEX plans_product_created_idx ON public.plans
  (merchant_id, product_id, created_at DESC, id DESC);
CREATE INDEX product_prices_plan_idx ON public.product_prices
  (merchant_id, plan_id, created_at DESC, id DESC) WHERE plan_id IS NOT NULL;
CREATE INDEX product_prices_product_created_idx ON public.product_prices
  (merchant_id, product_id, created_at DESC, id DESC);
CREATE INDEX products_created_idx ON public.products (merchant_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX reconciliation_runs_legacy_day_key ON public.reconciliation_runs
  (run_date, payment_provider_id) WHERE request_hash IS NULL;
CREATE INDEX reconciliation_runs_payment_provider_scope_idx ON public.reconciliation_runs
  (payment_provider_id, currency, created_at DESC, id DESC);
CREATE UNIQUE INDEX reconciliation_runs_request_key ON public.reconciliation_runs
  (payment_provider_id, currency, run_key) WHERE request_hash IS NOT NULL;
CREATE INDEX refunds_merchant_created_idx ON public.refunds (merchant_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX refunds_payment_provider_reference_key ON public.refunds
  (payment_provider_id, provider_refund_reference)
  WHERE request_hash IS NOT NULL AND provider_refund_reference IS NOT NULL;
CREATE UNIQUE INDEX refunds_request_key ON public.refunds (merchant_id, idempotency_key)
  WHERE request_hash IS NOT NULL;
CREATE INDEX settlements_merchant_created_idx ON public.settlements
  (merchant_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX settlements_provider_reference_key ON public.settlements
  (merchant_id, payment_provider_id, provider_reference) WHERE request_hash IS NOT NULL;
CREATE INDEX subscriptions_created_idx ON public.subscriptions (merchant_id, created_at DESC, id DESC);
CREATE INDEX subscriptions_customer_created_idx ON public.subscriptions
  (merchant_id, customer_id, created_at DESC, id DESC);
CREATE INDEX subscriptions_default_tax_rate_idx ON public.subscriptions
  (default_tax_rate_id, merchant_id) WHERE default_tax_rate_id IS NOT NULL;
CREATE INDEX tax_rates_created_idx ON public.tax_rates (merchant_id, created_at DESC, id DESC);

-- 8. Guard, ledger and notification functions without the partition.
CREATE OR REPLACE FUNCTION public.account_verifications_preserve_dispatch()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    IF ROW(
        NEW.id,
        NEW.account_id,
        NEW.merchant_id,
        NEW.payment_provider_id,
        NEW.method,
        NEW.provider_account_id,
        NEW.created_at
    ) IS DISTINCT FROM ROW(
        OLD.id,
        OLD.account_id,
        OLD.merchant_id,
        OLD.payment_provider_id,
        OLD.method,
        OLD.provider_account_id,
        OLD.created_at
    ) THEN
        RAISE EXCEPTION
            'Bank verification identity and routing are immutable'
            USING ERRCODE = '23514';
    END IF;

    IF OLD.provider_reference IS NOT NULL
        AND NEW.provider_reference
            IS DISTINCT FROM OLD.provider_reference
    THEN
        RAISE EXCEPTION
            'Partner verification reference is immutable'
            USING ERRCODE = '23514';
    END IF;

    IF OLD.dispatch_started_at IS NOT NULL THEN
        IF NEW.dispatch_started_at
            IS DISTINCT FROM OLD.dispatch_started_at
        THEN
            RAISE EXCEPTION
                'Bank verification dispatch cannot be reset'
                USING ERRCODE = '23514';
        END IF;
    ELSIF NEW.dispatch_started_at IS NOT NULL THEN
        IF OLD.provider_account_id IS NULL
            OR OLD.provider_reference IS NOT NULL
            OR NEW.provider_reference IS NOT NULL
        THEN
            RAISE EXCEPTION
                'Dispatch must be claimed before binding a payment_provider reference'
                USING ERRCODE = '23514';
        END IF;

        NEW.dispatch_started_at := statement_timestamp();
    END IF;

    IF OLD.provider_reference IS NULL
        AND NEW.provider_reference IS NOT NULL
        AND OLD.dispatch_started_at IS NULL
    THEN
        RAISE EXCEPTION
            'Bank verification has not been claimed for dispatch'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.billing_guard_invoice_collection()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  bill public.invoices%ROWTYPE;
  remaining NUMERIC;
BEGIN
  IF NEW.invoice_id IS NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'payments' THEN
    -- Recorded provider outcomes must still be accepted after an uncertain result.
    IF NEW.status::text NOT IN ('created', 'pending') THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
      IF OLD.status::text <> 'created' OR NEW.status::text <> 'pending' THEN RETURN NEW; END IF;
    END IF;
  END IF;

  SELECT * INTO bill FROM public.invoices
  WHERE id = NEW.invoice_id AND merchant_id = NEW.merchant_id
    AND currency = NEW.currency
  FOR UPDATE;
  IF NOT FOUND OR bill.status NOT IN ('open', 'uncollectible')
    OR bill.issued_at IS NULL OR bill.customer_id IS DISTINCT FROM NEW.customer_id
    OR NEW.payment_link_id IS NOT NULL THEN
    RAISE EXCEPTION 'Invoice collection requires a matching payable invoice'
      USING ERRCODE = '23514', CONSTRAINT = 'billing_invoice_not_collectible';
  END IF;
  SELECT bill.total_minor::numeric - COALESCE(SUM(amount_minor), 0)
  INTO remaining FROM public.invoice_payments WHERE invoice_id = bill.id;
  IF NEW.amount_minor <= 0 OR NEW.amount_minor::numeric > remaining THEN
    RAISE EXCEPTION 'Invoice collection exceeds the remaining balance'
      USING ERRCODE = '23514', CONSTRAINT = 'billing_invoice_balance_changed';
  END IF;

  IF TG_TABLE_NAME = 'payments' AND EXISTS (
    SELECT 1 FROM public.payments AS payment
    WHERE payment.invoice_id = bill.id AND payment.id <> NEW.id AND (
      payment.status::text IN ('created', 'pending') OR (
        payment.status::text IN ('succeeded', 'partially_refunded', 'refunded') AND NOT EXISTS (
          SELECT 1 FROM public.invoice_payments AS receipt WHERE receipt.payment_id = payment.id
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Invoice already has an unsettled payment'
      USING ERRCODE = '23514', CONSTRAINT = 'billing_invoice_payment_in_progress';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.billing_guard_tax_configuration()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  merchant_vat_status TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.id,
      NEW.merchant_id,
      NEW.currency,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.id,
      OLD.merchant_id,
      OLD.currency,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Billing identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.tax_calculation = 'rates'
      AND NEW.tax_calculation <> 'rates' THEN
      RAISE EXCEPTION
        'Rate-based billing cannot revert to manual tax calculation'
        USING ERRCODE = '23514';
    END IF;

    -- Preserve unrelated updates after rate archival or VAT profile changes.
    IF (
      NEW.tax_calculation,
      NEW.default_tax_rate_id
    ) IS NOT DISTINCT FROM (
      OLD.tax_calculation,
      OLD.default_tax_rate_id
    ) THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Existing manual billing does not require a configured VAT profile.
  IF NEW.tax_calculation = 'manual' THEN
    RETURN NEW;
  END IF;

  SELECT merchant.vat_status
  INTO merchant_vat_status
  FROM public.merchants AS merchant
  WHERE merchant.id = NEW.merchant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Billing merchant does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF merchant_vat_status = 'unknown' THEN
    RAISE EXCEPTION
      'Configure the merchant VAT status before enabling calculated taxation'
      USING ERRCODE = '23514';
  END IF;

  -- A configured merchant may explicitly select no default tax.
  IF NEW.default_tax_rate_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF merchant_vat_status <> 'registered' THEN
    RAISE EXCEPTION
      'Only VAT-registered merchants can select billing tax rates'
      USING ERRCODE = '23514';
  END IF;

  PERFORM 1
  FROM public.tax_rates AS rate
  WHERE rate.id = NEW.default_tax_rate_id
    AND rate.merchant_id = NEW.merchant_id
    AND rate.active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Billing default tax rate must be active and belong to its merchant'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.checkout_line_item_taxes_guard_quote()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  session_key UUID;
  quote public.checkout_sessions%ROWTYPE;
  item public.checkout_line_items%ROWTYPE;
  rate public.tax_rates%ROWTYPE;

  selected_rate_id UUID;
  discounted_amount BIGINT;
  expected_tax BIGINT;
  expected_base BIGINT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.checkout_line_item_id,
      NEW.checkout_session_id,
      NEW.merchant_id,
      NEW.currency,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.checkout_line_item_id,
      OLD.checkout_session_id,
      OLD.merchant_id,
      OLD.currency,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Checkout tax identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  session_key := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.checkout_session_id
    ELSE NEW.checkout_session_id
  END;

  SELECT *
  INTO quote
  FROM public.checkout_sessions
  WHERE id = session_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkout quote does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF quote.quote_xid IS DISTINCT FROM pg_current_xact_id()
    OR quote.status <> 'open'
    OR quote.payment_id IS NOT NULL THEN
    RAISE EXCEPTION
      'Checkout taxes can only change while creating their quote'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF quote.tax_calculation <> 'rates'
    OR quote.issuer_vat_status IS DISTINCT FROM 'registered' THEN
    RAISE EXCEPTION
      'Checkout tax snapshots require a registered issuer and rate-based calculation'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.merchant_id := COALESCE(
      NEW.merchant_id,
      quote.merchant_id
    );

    NEW.currency := COALESCE(
      NEW.currency,
      quote.currency
    );
  END IF;

  IF (
    NEW.merchant_id,
    NEW.currency
  ) IS DISTINCT FROM (
    quote.merchant_id,
    quote.currency
  ) THEN
    RAISE EXCEPTION 'Checkout tax scope must match its quote'
      USING ERRCODE = '23503';
  END IF;

  SELECT *
  INTO item
  FROM public.checkout_line_items
  WHERE id = NEW.checkout_line_item_id
    AND checkout_session_id = quote.id
    AND merchant_id = quote.merchant_id
    AND currency = quote.currency;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkout tax must reference a line on its quote'
      USING ERRCODE = '23503';
  END IF;

  selected_rate_id := CASE
    WHEN item.tax_rate_override THEN item.tax_rate_id
    ELSE quote.default_tax_rate_id
  END;

  IF selected_rate_id IS NULL
    OR NEW.tax_rate_id IS DISTINCT FROM selected_rate_id THEN
    RAISE EXCEPTION
      'Checkout tax snapshot must match its line tax selection'
      USING ERRCODE = '23514';
  END IF;

  SELECT *
  INTO rate
  FROM public.tax_rates
  WHERE id = selected_rate_id
    AND merchant_id = quote.merchant_id
    AND active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Checkout tax rate must be active and belong to its merchant'
      USING ERRCODE = '23514';
  END IF;

  discounted_amount := item.line_amount_minor - item.discount_minor;

  expected_tax := public.billing_tax_amount(
    discounted_amount,
    rate.percentage,
    rate.inclusive
  );

  expected_base := CASE
    WHEN rate.inclusive THEN discounted_amount - expected_tax
    ELSE discounted_amount
  END;

  IF (
    NEW.taxable_amount_minor,
    NEW.amount_minor
  ) IS DISTINCT FROM (
    expected_base,
    expected_tax
  ) THEN
    RAISE EXCEPTION
      'Checkout tax amounts must match the discounted line'
      USING ERRCODE = '23514';
  END IF;

  -- Freeze catalogue values instead of trusting supplied labels or rates.
  NEW.display_name := rate.display_name;
  NEW.country := rate.country;
  NEW.percentage := rate.percentage;
  NEW.inclusive := rate.inclusive;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.checkout_line_items_guard_quote()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  session_key UUID;
  quote public.checkout_sessions%ROWTYPE;
  selected_rate_id UUID;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.id,
      NEW.checkout_session_id,
      NEW.merchant_id,
      NEW.currency
    ) IS DISTINCT FROM (
      OLD.id,
      OLD.checkout_session_id,
      OLD.merchant_id,
      OLD.currency
    ) THEN
      RAISE EXCEPTION 'Checkout line identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  session_key := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.checkout_session_id
    ELSE NEW.checkout_session_id
  END;

  SELECT *
  INTO quote
  FROM public.checkout_sessions
  WHERE id = session_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkout quote does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF quote.quote_xid IS DISTINCT FROM pg_current_xact_id()
    OR quote.status <> 'open'
    OR quote.payment_id IS NOT NULL THEN
    RAISE EXCEPTION
      'Checkout lines can only change while creating their quote'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  -- Existing repository inserts omit these derived scope fields.
  IF TG_OP = 'INSERT' THEN
    NEW.merchant_id := COALESCE(
      NEW.merchant_id,
      quote.merchant_id
    );

    NEW.currency := COALESCE(
      NEW.currency,
      quote.currency
    );
  END IF;

  IF (
    NEW.merchant_id,
    NEW.currency
  ) IS DISTINCT FROM (
    quote.merchant_id,
    quote.currency
  ) THEN
    RAISE EXCEPTION 'Checkout line scope must match its quote'
      USING ERRCODE = '23503';
  END IF;

  IF quote.tax_calculation = 'manual' THEN
    IF NEW.discount_minor <> 0
      OR NEW.tax_rate_override
      OR NEW.tax_rate_id IS NOT NULL THEN
      RAISE EXCEPTION
        'Manual checkout lines cannot contain calculated tax selections or discounts'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NOT NEW.tax_rate_override
    AND NEW.tax_rate_id IS NOT NULL THEN
    RAISE EXCEPTION
      'Inherited checkout taxation cannot specify an override rate'
      USING ERRCODE = '23514';
  END IF;

  selected_rate_id := CASE
    WHEN NEW.tax_rate_override THEN NEW.tax_rate_id
    ELSE quote.default_tax_rate_id
  END;

  IF selected_rate_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF quote.issuer_vat_status IS DISTINCT FROM 'registered' THEN
    RAISE EXCEPTION
      'Only VAT-registered issuers can select checkout tax rates'
      USING ERRCODE = '23514';
  END IF;

  PERFORM 1
  FROM public.tax_rates AS rate
  WHERE rate.id = selected_rate_id
    AND rate.merchant_id = quote.merchant_id
    AND rate.active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Checkout line tax rate must be active and belong to its merchant'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.checkout_sessions_guard_quote()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  merchant_vat_status TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.id,
      NEW.merchant_id,
      NEW.currency,
      NEW.payment_link_id,
      NEW.invoice_id,
      NEW.amount_minor,
      NEW.subtotal_minor,
      NEW.discount_minor,
      NEW.tax_minor,
      NEW.inclusive_tax_minor,
      NEW.tax_calculation,
      NEW.default_tax_rate_id,
      NEW.issuer_vat_status,
      NEW.created_at,
      NEW.quote_xid
    ) IS DISTINCT FROM (
      OLD.id,
      OLD.merchant_id,
      OLD.currency,
      OLD.payment_link_id,
      OLD.invoice_id,
      OLD.amount_minor,
      OLD.subtotal_minor,
      OLD.discount_minor,
      OLD.tax_minor,
      OLD.inclusive_tax_minor,
      OLD.tax_calculation,
      OLD.default_tax_rate_id,
      OLD.issuer_vat_status,
      OLD.created_at,
      OLD.quote_xid
    ) THEN
      RAISE EXCEPTION 'Checkout quote contents are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.status <> 'open'
    OR NEW.payment_id IS NOT NULL
    OR NEW.completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Checkout quotes must start open without a payment'
      USING ERRCODE = '23514';
  END IF;

  -- Never trust a caller-supplied creation transaction.
  NEW.quote_xid := pg_current_xact_id();

  IF NEW.tax_calculation = 'manual' THEN
    -- Compatibility with existing manual checkout inserts.
    NEW.subtotal_minor := COALESCE(
      NEW.subtotal_minor,
      NEW.amount_minor
    );

    RETURN NEW;
  END IF;

  IF NEW.invoice_id IS NOT NULL THEN
    RAISE EXCEPTION
      'Invoice collection must use its payable amount without recalculating VAT'
      USING ERRCODE = '23514';
  END IF;

  SELECT merchant.vat_status
  INTO merchant_vat_status
  FROM public.merchants AS merchant
  WHERE merchant.id = NEW.merchant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkout merchant does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF merchant_vat_status = 'unknown'
    OR NEW.issuer_vat_status IS DISTINCT FROM merchant_vat_status THEN
    RAISE EXCEPTION
      'Checkout VAT snapshot must match the configured merchant VAT status'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.default_tax_rate_id IS NOT NULL THEN
    PERFORM 1
    FROM public.tax_rates AS rate
    WHERE rate.id = NEW.default_tax_rate_id
      AND rate.merchant_id = NEW.merchant_id
      AND rate.active
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Checkout default tax rate must be active and belong to its merchant'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.customers_preserve_identity()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF (NEW.id, NEW.merchant_id, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.merchant_id, OLD.created_at) THEN
    RAISE EXCEPTION 'Customer identity and scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.anonymized_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Anonymized customer records are immutable'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.invoice_item_taxes_require_draft()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  invoice_key UUID;
  bill public.invoices%ROWTYPE;
  item public.invoice_items%ROWTYPE;
  rate public.tax_rates%ROWTYPE;

  expected_rate_id UUID;
  discounted_amount BIGINT;
  expected_tax BIGINT;
  expected_base BIGINT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.invoice_item_id,
      NEW.invoice_id,
      NEW.merchant_id,
      NEW.currency,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.invoice_item_id,
      OLD.invoice_id,
      OLD.merchant_id,
      OLD.currency,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Invoice tax identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  invoice_key := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.invoice_id
    ELSE NEW.invoice_id
  END;

  SELECT *
  INTO bill
  FROM public.invoices
  WHERE id = invoice_key
  FOR UPDATE;

  IF NOT FOUND OR bill.status <> 'draft' THEN
    RAISE EXCEPTION 'Invoice tax changes require a draft invoice'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF (
    NEW.merchant_id,
    NEW.currency
  ) IS DISTINCT FROM (
    bill.merchant_id,
    bill.currency
  ) THEN
    RAISE EXCEPTION 'Invoice tax scope must match its invoice'
      USING ERRCODE = '23503';
  END IF;

  IF bill.tax_calculation <> 'rates'
    OR bill.issuer_vat_status IS DISTINCT FROM 'registered' THEN
    RAISE EXCEPTION
      'Tax snapshots require a registered issuer and rate-based calculation'
      USING ERRCODE = '23514';
  END IF;

  SELECT *
  INTO item
  FROM public.invoice_items
  WHERE id = NEW.invoice_item_id
    AND invoice_id = bill.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice tax must reference an item on its invoice'
      USING ERRCODE = '23503';
  END IF;

  expected_rate_id := CASE
    WHEN item.tax_rate_override THEN item.tax_rate_id
    ELSE bill.default_tax_rate_id
  END;

  IF expected_rate_id IS NULL
    OR NEW.tax_rate_id IS DISTINCT FROM expected_rate_id THEN
    RAISE EXCEPTION 'Invoice tax must match the item tax selection'
      USING ERRCODE = '23514';
  END IF;

  SELECT *
  INTO rate
  FROM public.tax_rates
  WHERE id = expected_rate_id
    AND merchant_id = bill.merchant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tax rate must belong to the invoice merchant'
      USING ERRCODE = '23503';
  END IF;

  IF NOT rate.active THEN
    RAISE EXCEPTION 'An archived rate cannot create or refresh a tax snapshot'
      USING ERRCODE = '23514';
  END IF;

  discounted_amount := item.line_amount_minor - item.discount_minor;

  expected_tax := public.billing_tax_amount(
    discounted_amount,
    rate.percentage,
    rate.inclusive
  );

  expected_base := CASE
    WHEN rate.inclusive THEN discounted_amount - expected_tax
    ELSE discounted_amount
  END;

  IF (
    NEW.taxable_amount_minor,
    NEW.amount_minor
  ) IS DISTINCT FROM (
    expected_base,
    expected_tax
  ) THEN
    RAISE EXCEPTION 'Invoice tax amounts must match the discounted line'
      USING ERRCODE = '23514';
  END IF;

  -- Snapshot catalogue values instead of trusting supplied labels or rates.
  NEW.display_name := rate.display_name;
  NEW.country := rate.country;
  NEW.percentage := rate.percentage;
  NEW.inclusive := rate.inclusive;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.invoice_items_require_draft()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  invoice_key UUID;
  invoice_status TEXT;
  price_amount BIGINT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    invoice_key := OLD.invoice_id;
  ELSE
    invoice_key := NEW.invoice_id;
  END IF;

  IF TG_OP = 'UPDATE' AND (
    NEW.id, NEW.invoice_id, NEW.merchant_id,
    NEW.currency, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.invoice_id, OLD.merchant_id,
    OLD.currency, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Invoice item identity is immutable'
      USING ERRCODE = '23514';
  END IF;

  SELECT status INTO invoice_status
  FROM public.invoices
  WHERE id = invoice_key
  FOR UPDATE;

  IF NOT FOUND OR invoice_status <> 'draft' THEN
    RAISE EXCEPTION 'Invoice items require a draft invoice'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF NEW.price_id IS NOT NULL THEN
    SELECT unit_amount_minor INTO price_amount
    FROM public.product_prices
    WHERE id = NEW.price_id;

    IF NOT FOUND OR price_amount IS DISTINCT FROM NEW.unit_amount_minor THEN
      RAISE EXCEPTION 'Invoice item must snapshot the referenced price amount'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.invoice_payments_require_capture()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  bill public.invoices%ROWTYPE;
  receipt public.payments%ROWTYPE;
  existing public.invoice_payments%ROWTYPE;
BEGIN
  -- Repositories use the same lock order: invoice, then payment.
  SELECT * INTO bill
  FROM public.invoices
  WHERE id = NEW.invoice_id
  FOR UPDATE;

  IF NOT FOUND OR bill.issued_at IS NULL THEN
    RAISE EXCEPTION 'Payment receipts require an issued invoice'
      USING ERRCODE = '23514';
  END IF;

  -- Matching replays remain valid after the original payment is refunded.
  SELECT * INTO existing
  FROM public.invoice_payments
  WHERE payment_id = NEW.payment_id;

  IF FOUND THEN
    IF (
      existing.invoice_id, existing.merchant_id,
      existing.currency, existing.amount_minor
    ) IS DISTINCT FROM (
      NEW.invoice_id, NEW.merchant_id,
      NEW.currency, NEW.amount_minor
    ) THEN
      RAISE EXCEPTION 'Payment receipt conflicts with its original invoice'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  SELECT * INTO receipt
  FROM public.payments
  WHERE id = NEW.payment_id
  FOR UPDATE;

  IF NOT FOUND
    OR receipt.status::text <> 'succeeded'
    OR receipt.amount_refunded_minor <> 0
    OR receipt.request_hash IS NULL
    OR receipt.capture_transaction_id IS NULL
    OR receipt.succeeded_at IS NULL
    OR receipt.invoice_id IS DISTINCT FROM NEW.invoice_id
    OR receipt.amount_minor IS DISTINCT FROM NEW.amount_minor
    OR receipt.customer_id IS DISTINCT FROM bill.customer_id THEN
    RAISE EXCEPTION 'Invoice receipt requires a matching unrefunded managed capture'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.invoices_preserve_document()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  merchant_vat_status TEXT;
  selected_rate RECORD;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' OR NEW.issued_at IS NOT NULL
      OR NEW.paid_at IS NOT NULL OR NEW.voided_at IS NOT NULL THEN
      RAISE EXCEPTION 'Invoices must start as drafts'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF (
    NEW.id, NEW.merchant_id, NEW.customer_id, NEW.currency, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.merchant_id, OLD.customer_id, OLD.currency, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Invoice identity and customer scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status <> 'draft' AND (
    NEW.number, NEW.billing_details_encrypted,
    NEW.subtotal_minor, NEW.discount_minor, NEW.tax_minor,
    NEW.inclusive_tax_minor, NEW.tax_calculation,
    NEW.default_tax_rate_id, NEW.issuer_vat_status,
    NEW.period_start, NEW.period_end, NEW.due_at, NEW.issued_at
  ) IS DISTINCT FROM (
    OLD.number, OLD.billing_details_encrypted,
    OLD.subtotal_minor, OLD.discount_minor, OLD.tax_minor,
    OLD.inclusive_tax_minor, OLD.tax_calculation,
    OLD.default_tax_rate_id, OLD.issuer_vat_status,
    OLD.period_start, OLD.period_end, OLD.due_at, OLD.issued_at
  ) THEN
    RAISE EXCEPTION 'Issued invoice contents are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.tax_calculation = 'rates'
    AND NEW.tax_calculation <> 'rates' THEN
    RAISE EXCEPTION
      'Rate-based invoices cannot revert to manual tax calculation'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'draft' AND NEW.status IN ('open', 'paid', 'void'))
      OR
      (OLD.status = 'open' AND NEW.status IN ('paid', 'void', 'uncollectible'))
      OR
      (OLD.status = 'uncollectible' AND NEW.status IN ('paid', 'void'))
    ) THEN
      RAISE EXCEPTION 'Invalid invoice status transition'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.status = 'draft' AND NEW.status IN ('open', 'paid') THEN
      IF NEW.tax_calculation = 'rates' THEN
        SELECT merchant.vat_status
        INTO merchant_vat_status
        FROM public.merchants AS merchant
        WHERE merchant.id = NEW.merchant_id
        FOR SHARE;

        IF NOT FOUND
          OR merchant_vat_status = 'unknown'
          OR NEW.issuer_vat_status
             IS DISTINCT FROM merchant_vat_status THEN
          RAISE EXCEPTION
            'Invoice VAT snapshot must match the configured merchant VAT status'
            USING ERRCODE = '23514';
        END IF;

        IF NEW.issuer_vat_status <> 'registered' AND (
          NEW.default_tax_rate_id IS NOT NULL
          OR NEW.tax_minor <> 0
          OR NEW.inclusive_tax_minor <> 0
        ) THEN
          RAISE EXCEPTION
            'Exempt and out-of-scope issuers cannot charge VAT'
            USING ERRCODE = '23514';
        END IF;

        -- Lock selected rates in a consistent order until commit.
        FOR selected_rate IN
          SELECT rate.id, rate.active
          FROM public.tax_rates AS rate
          WHERE rate.merchant_id = NEW.merchant_id
            AND (
              rate.id = NEW.default_tax_rate_id
              OR EXISTS (
                SELECT 1
                FROM public.invoice_items AS item
                WHERE item.invoice_id = NEW.id
                  AND item.tax_rate_override
                  AND item.tax_rate_id = rate.id
              )
            )
          ORDER BY rate.id
          FOR SHARE OF rate
        LOOP
          IF NOT selected_rate.active THEN
            RAISE EXCEPTION
              'Invoice tax selections must be active when issued'
              USING ERRCODE = '23514';
          END IF;
        END LOOP;
      END IF;

      NEW.issued_at := clock_timestamp();

      -- Generated columns are not available in BEFORE triggers.
      IF (
        NEW.subtotal_minor - NEW.discount_minor
          + (NEW.tax_minor - NEW.inclusive_tax_minor)
      ) = 0 THEN
        NEW.status := 'paid';
      END IF;
    END IF;

    IF NEW.status = 'paid' THEN
      NEW.paid_at := clock_timestamp();
    END IF;

    IF NEW.status = 'void' THEN
      IF EXISTS (
        SELECT 1
        FROM public.invoice_payments
        WHERE invoice_id = OLD.id
      ) THEN
        RAISE EXCEPTION 'An invoice with receipts cannot be voided'
          USING ERRCODE = '23514';
      END IF;

      IF OLD.status = 'draft' THEN
        NEW.issued_at := NULL;
      END IF;

      NEW.voided_at := clock_timestamp();
    END IF;
  ELSIF (
    NEW.issued_at,
    NEW.paid_at,
    NEW.voided_at
  ) IS DISTINCT FROM (
    OLD.issued_at,
    OLD.paid_at,
    OLD.voided_at
  ) THEN
    RAISE EXCEPTION 'Invoice timestamps are managed by the database'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    clock_timestamp()
  );

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.ledger_apply_entry()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    account          public.ledger_accounts%ROWTYPE;
    delta            BIGINT;
    new_balance      BIGINT;
BEGIN
    -- Serialize postings to the same transaction without conflicting with
    -- the KEY SHARE lock acquired by the entry's foreign key.
    PERFORM 1
    FROM public.ledger_transactions
    WHERE id = NEW.transaction_id
    FOR NO KEY UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ledger transaction does not exist'
            USING ERRCODE = '23503';
    END IF;

    SELECT * INTO account
    FROM public.ledger_accounts
    WHERE id = NEW.account_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ledger account does not exist'
            USING ERRCODE = '23503';
    END IF;

    IF NEW.currency <> account.currency THEN
        RAISE EXCEPTION 'Ledger entry and account currencies must match'
            USING ERRCODE = '23514';
    END IF;

    delta := CASE
        WHEN account.normal_balance::text = NEW.direction::text THEN NEW.amount_minor
        ELSE -NEW.amount_minor
    END;

    INSERT INTO public.account_balances (account_id, balance_minor, updated_at)
    VALUES (NEW.account_id, delta, now())
    ON CONFLICT (account_id) DO UPDATE
        SET balance_minor = account_balances.balance_minor + EXCLUDED.balance_minor,
            updated_at = now()
    RETURNING balance_minor INTO new_balance;

    IF new_balance < 0 AND NOT account.allow_negative THEN
        RAISE EXCEPTION 'Ledger entry would cause insufficient balance'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.ledger_prepare_posting()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    original public.ledger_transactions%ROWTYPE;
BEGIN
    IF NEW.request_hash IS NULL THEN
        RAISE EXCEPTION 'New ledger postings require a request fingerprint'
            USING ERRCODE = '23514';
    END IF;

    NEW.posting_xid := pg_current_xact_id();
    NEW.posted_at := clock_timestamp();

    IF NEW.payment_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.payments
        WHERE id = NEW.payment_id AND merchant_id = NEW.merchant_id
    ) THEN
        RAISE EXCEPTION 'Ledger payment reference does not match the posting context'
            USING ERRCODE = '23514';
    END IF;
    IF NEW.payout_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.payouts
        WHERE id = NEW.payout_id AND merchant_id = NEW.merchant_id
    ) THEN
        RAISE EXCEPTION 'Ledger payout reference does not match the posting context'
            USING ERRCODE = '23514';
    END IF;
    IF NEW.refund_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.refunds AS r
        JOIN public.payments AS p ON p.id = r.payment_id
        WHERE r.id = NEW.refund_id AND p.merchant_id = NEW.merchant_id
          AND (NEW.payment_id IS NULL OR NEW.payment_id = r.payment_id)
    ) THEN
        RAISE EXCEPTION 'Ledger refund reference does not match the posting context'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.reversal_of IS NOT NULL THEN
        SELECT * INTO original FROM public.ledger_transactions
        WHERE id = NEW.reversal_of FOR NO KEY UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Original ledger transaction does not exist'
                USING ERRCODE = '23503';
        END IF;
        IF NEW.merchant_id IS DISTINCT FROM original.merchant_id THEN
            RAISE EXCEPTION 'Ledger reversal must match the original posting context'
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.merchant_tax_settings_validate()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  rate_active BOOLEAN;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.merchant_id,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.merchant_id,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION
        'Merchant tax settings identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;

    NEW.updated_at := GREATEST(
      OLD.updated_at,
      statement_timestamp()
    );

    IF NEW.default_tax_rate_id
       IS NOT DISTINCT FROM OLD.default_tax_rate_id THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.default_tax_rate_id IS NOT NULL THEN
    SELECT rate.active
    INTO rate_active
    FROM public.tax_rates AS rate
    WHERE rate.id = NEW.default_tax_rate_id
      AND rate.merchant_id = NEW.merchant_id
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Default tax rate must belong to the same merchant'
        USING ERRCODE = '23503';
    END IF;

    IF NOT rate_active THEN
      RAISE EXCEPTION
        'An archived tax rate cannot be assigned as the default'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.notify_invoice_payment_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'resource_changes',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', 'invoice',
      'merchantId', NEW.merchant_id,
      'resourceId', NEW.invoice_id
    )::text
  );

  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.notify_resource_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'resource_changes',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', TG_ARGV[0],
      'merchantId', NEW.merchant_id,
      'resourceId', NEW.id
    )::text
  );

  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.notify_transaction_feed_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  target_merchant_id UUID;
BEGIN
  IF TG_TABLE_NAME = 'refunds' THEN
    -- The recorded payment owns the refund's merchant.
    SELECT payment.merchant_id
      INTO target_merchant_id
    FROM public.payments AS payment
    WHERE payment.id = NEW.payment_id;
  ELSE
    target_merchant_id := NEW.merchant_id;
  END IF;

  IF target_merchant_id IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM pg_catalog.pg_notify(
    'resource_changes',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', 'transaction_feed',
      'merchantId', target_merchant_id,
      'resourceId', target_merchant_id
    )::text
  );

  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.payment_capacity_error(wallet_key uuid, excluded_payment uuid, incoming bigint, include_admissions boolean)
 RETURNS text
 LANGUAGE plpgsql
AS $function$
DECLARE
    wallet public.wallets%ROWTYPE;
    limits public.wallet_tier_limits%ROWTYPE;
    n BIGINT;
    valid BIGINT;
    balances NUMERIC;
    admissions NUMERIC;
    monthly NUMERIC;
    month_start TIMESTAMPTZ;
BEGIN
    SELECT * INTO wallet FROM public.wallets WHERE id = wallet_key FOR UPDATE;
    IF NOT FOUND THEN RETURN 'account_configuration'; END IF;
    SELECT * INTO limits FROM public.wallet_tier_limits WHERE tier = wallet.tier FOR SHARE;
    IF NOT FOUND OR limits.max_balance_minor <= 0 OR limits.max_monthly_in_minor <= 0
        OR limits.max_single_txn_minor <= 0 THEN RETURN 'limits_invalid'; END IF;
    SELECT COUNT(*), COUNT(*) FILTER (WHERE b.account_id IS NOT NULL AND b.balance_minor >= 0
        AND a.currency = wallet.currency
        AND a.normal_balance = 'credit' AND NOT a.allow_negative), COALESCE(SUM(b.balance_minor), 0)
      INTO n, valid, balances
      FROM public.ledger_accounts a LEFT JOIN public.account_balances b ON b.account_id = a.id
      WHERE a.wallet_id = wallet.id AND a.type IN ('merchant_pending', 'merchant_available', 'merchant_reserved');
    IF n <> 3 OR valid <> 3 THEN RETURN 'account_configuration'; END IF;
    admissions := 0;
    IF include_admissions THEN
      SELECT COALESCE(SUM(amount_minor), 0) INTO admissions FROM public.payments
        WHERE wallet_id = wallet.id AND currency = wallet.currency
          AND status = 'pending' AND id IS DISTINCT FROM excluded_payment;
    END IF;
    month_start := date_trunc('month', statement_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
    SELECT COALESCE(SUM(amount_minor), 0) INTO monthly FROM public.payments
      WHERE wallet_id = wallet.id AND currency = wallet.currency
        AND succeeded_at IS NOT NULL AND confirmed_at >= month_start
        AND confirmed_at < ((month_start AT TIME ZONE 'UTC' + INTERVAL '1 month') AT TIME ZONE 'UTC');
    IF incoming > limits.max_single_txn_minor THEN RETURN 'single_transaction_limit'; END IF;
    IF balances + admissions + incoming > limits.max_balance_minor THEN RETURN 'wallet_balance_limit'; END IF;
    IF monthly + admissions + incoming > limits.max_monthly_in_minor THEN RETURN 'monthly_incoming_limit'; END IF;
    RETURN NULL;
END $function$
;

CREATE OR REPLACE FUNCTION public.payments_check_capture()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  payment_key UUID;
  payment_row public.payments%ROWTYPE;
  journal public.ledger_transactions%ROWTYPE;
  entry_count BIGINT;
  pending_count BIGINT;
  receivable_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'payments' THEN
    payment_key := NEW.id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      SELECT *
      INTO journal
      FROM public.ledger_transactions
      WHERE id = NEW.transaction_id;
    ELSE
      journal := NEW;
    END IF;

    IF journal.type = 'payment_captured' AND (
      journal.payment_id IS NULL
      OR journal.payout_id IS NOT NULL
      OR journal.refund_id IS NOT NULL
      OR journal.reversal_of IS NOT NULL
    ) THEN
      RAISE EXCEPTION
        'Capture journal requires only its original payment reference'
        USING ERRCODE = '23514';
    END IF;

    -- Resolve reversals through their original journal first.
    -- Changing or omitting the reversal's payment reference must
    -- never bypass validation of the original capture.
    IF journal.reversal_of IS NOT NULL THEN
      SELECT original.payment_id
      INTO payment_key
      FROM public.ledger_transactions original
      WHERE original.id = journal.reversal_of;
    END IF;

    IF payment_key IS NULL THEN
      payment_key := journal.payment_id;
    END IF;
  END IF;

  IF payment_key IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO payment_row
  FROM public.payments
  WHERE id = payment_key
  FOR NO KEY UPDATE;

  IF NOT FOUND OR payment_row.request_hash IS NULL THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ledger_transactions t
    WHERE t.payment_id = payment_key
      AND t.type = 'payment_captured'
      AND t.id IS DISTINCT FROM payment_row.capture_transaction_id
  ) THEN
    RAISE EXCEPTION
      'Capture journal must link to its confirmed payment'
      USING ERRCODE = '23514';
  END IF;

  IF payment_row.status NOT IN (
    'succeeded',
    'partially_refunded',
    'refunded'
  ) THEN
    IF payment_row.capture_transaction_id IS NOT NULL THEN
      RAISE EXCEPTION
        'Uncaptured payment cannot reference a capture journal'
        USING ERRCODE = '23514';
    END IF;

    RETURN NULL;
  END IF;

  IF payment_row.capture_transaction_id IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.id = payment_row.capture_transaction_id
        AND t.payment_id = payment_key
        AND t.merchant_id = payment_row.merchant_id
        AND t.type = 'payment_captured'
        AND t.reversal_of IS NULL
        AND t.payout_id IS NULL
        AND t.refund_id IS NULL
    )
    OR EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.reversal_of = payment_row.capture_transaction_id
    )
  THEN
    RAISE EXCEPTION
      'Captured payment requires its immutable original capture journal'
      USING ERRCODE = '23514';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (
      WHERE a.type = 'merchant_pending'
        AND a.wallet_id = payment_row.wallet_id
        AND a.currency = payment_row.currency
        AND a.normal_balance = 'credit'
        AND NOT a.allow_negative
        AND e.direction = 'credit'
        AND e.currency = payment_row.currency
        AND e.amount_minor = payment_row.amount_minor
    ),
    COUNT(*) FILTER (
      WHERE a.type = 'payment_provider_receivable'
        AND a.payment_provider_id = payment_row.payment_provider_id
        AND a.wallet_id IS NULL
        AND a.currency = payment_row.currency
        AND a.normal_balance = 'debit'
        AND NOT a.allow_negative
        AND e.direction = 'debit'
        AND e.currency = payment_row.currency
        AND e.amount_minor = payment_row.amount_minor
    )
  INTO entry_count, pending_count, receivable_count
  FROM public.ledger_entries e
  JOIN public.ledger_accounts a ON a.id = e.account_id
  WHERE e.transaction_id = payment_row.capture_transaction_id;

  IF entry_count <> 2
    OR pending_count <> 1
    OR receivable_count <> 1
  THEN
    RAISE EXCEPTION
      'Capture must debit the original provider receivable and credit the original wallet pending account for the full principal'
      USING ERRCODE = '23514';
  END IF;

  IF payment_row.status = 'succeeded' THEN
    PERFORM public.review_payment_capture(payment_key);
  END IF;

  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.payments_preserve_request()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  capacity_error TEXT;
  refund_increased BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Payment history cannot be deleted'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.request_hash IS NULL
      OR NEW.idempotency_key IS NULL
      OR NEW.wallet_id IS NULL
      OR NEW.provider_account_id IS NULL
    THEN
      RAISE EXCEPTION
        'New payments require request metadata and pinned payment routing'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.status <> 'created'
      OR NEW.version <> 0
      OR NEW.amount_refunded_minor <> 0
      OR NEW.pending_at IS NOT NULL
      OR NEW.capture_transaction_id IS NOT NULL
      OR NEW.confirmed_at IS NOT NULL
      OR NEW.outcome_source IS NOT NULL
    THEN
      RAISE EXCEPTION
        'New payments must start as unsubmitted created requests'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
  ELSE
    IF ROW(
      NEW.id,
      NEW.merchant_id,
      NEW.payment_provider_id,
      NEW.payment_link_id,
      NEW.customer_id,
      NEW.amount_minor,
      NEW.currency,
      NEW.order_ref,
      NEW.wallet_id,
      NEW.provider_account_id,
      NEW.idempotency_key,
      NEW.request_hash,
      NEW.created_at
    ) IS DISTINCT FROM ROW(
      OLD.id,
      OLD.merchant_id,
      OLD.payment_provider_id,
      OLD.payment_link_id,
      OLD.customer_id,
      OLD.amount_minor,
      OLD.currency,
      OLD.order_ref,
      OLD.wallet_id,
      OLD.provider_account_id,
      OLD.idempotency_key,
      OLD.request_hash,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Payment intent and routing are immutable'
        USING ERRCODE = '23514';
    END IF;

    -- Preserve the existing handling of historical unmanaged payments.
    IF OLD.request_hash IS NULL THEN
      RETURN NEW;
    END IF;

    IF NEW.version IS DISTINCT FROM OLD.version THEN
      RAISE EXCEPTION 'Payment version is managed by the database'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.pending_at IS DISTINCT FROM OLD.pending_at THEN
      RAISE EXCEPTION 'Payment pending timestamp is immutable'
        USING ERRCODE = '23514';
    END IF;

    -- Refunds change the refunded total and payment status.
    -- They must never rewrite the original provider outcome.
    IF OLD.status IN (
      'succeeded',
      'partially_refunded',
      'refunded',
      'failed',
      'canceled'
    ) AND ROW(
      NEW.provider_transaction_reference,
      NEW.succeeded_at,
      NEW.failure_code,
      NEW.capture_transaction_id,
      NEW.confirmed_at,
      NEW.outcome_source
    ) IS DISTINCT FROM ROW(
      OLD.provider_transaction_reference,
      OLD.succeeded_at,
      OLD.failure_code,
      OLD.capture_transaction_id,
      OLD.confirmed_at,
      OLD.outcome_source
    ) THEN
      RAISE EXCEPTION 'Original payment outcome is immutable'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.amount_refunded_minor < OLD.amount_refunded_minor THEN
      RAISE EXCEPTION 'Payment refunded total cannot decrease'
        USING ERRCODE = '23514';
    END IF;

    refund_increased :=
      NEW.amount_refunded_minor > OLD.amount_refunded_minor;

    IF refund_increased THEN
      IF OLD.status NOT IN ('succeeded', 'partially_refunded')
        OR NEW.status NOT IN ('partially_refunded', 'refunded')
      THEN
        RAISE EXCEPTION
          'Refund totals may increase only for captured payments'
          USING ERRCODE = '23514';
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM public.refunds r
        WHERE r.payment_id = OLD.id
          AND r.request_hash IS NOT NULL
      ) THEN
        RAISE EXCEPTION
          'Payment refund totals require managed refund accounting'
          USING ERRCODE = '23514';
      END IF;

      -- refunds_check_reservation() verifies the successful refund sum
      -- and all associated journals at transaction commit.

    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 'created' AND NEW.status = 'pending' THEN
        capacity_error := public.payment_capacity_error(
          NEW.wallet_id,
          NEW.id,
          NEW.amount_minor,
          TRUE
        );

        IF capacity_error IS NOT NULL THEN
          RAISE EXCEPTION 'Payment admission capacity check failed'
            USING
              ERRCODE = '23514',
              CONSTRAINT = 'payments_' || capacity_error;
        END IF;

        IF NOT EXISTS (
          SELECT 1
          FROM public.ledger_accounts a
          JOIN public.account_balances b ON b.account_id = a.id
          WHERE a.payment_provider_id = NEW.payment_provider_id
            AND a.currency = NEW.currency
            AND a.type = 'payment_provider_receivable'
            AND b.balance_minor >= 0
        ) THEN
          RAISE EXCEPTION 'Payment provider receivable account is not ready'
            USING
              ERRCODE = '23514',
              CONSTRAINT = 'payments_receivable_not_ready';
        END IF;

        NEW.pending_at := statement_timestamp();

      ELSIF OLD.status = 'pending'
        AND NEW.status IN ('succeeded', 'failed', 'canceled')
      THEN
        IF OLD.pending_at IS NULL OR NEW.outcome_source IS NULL THEN
          RAISE EXCEPTION
            'Payment outcome requires a claimed payment and normalized source'
            USING ERRCODE = '23514';
        END IF;

        NEW.confirmed_at := statement_timestamp();

      ELSE
        RAISE EXCEPTION 'Invalid payment lifecycle transition'
          USING ERRCODE = '23514';
      END IF;

    ELSIF NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at
      OR NEW.outcome_source IS DISTINCT FROM OLD.outcome_source
    THEN
      RAISE EXCEPTION 'Payment confirmation metadata is immutable'
        USING ERRCODE = '23514';
    END IF;

    IF refund_increased OR NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.version := OLD.version + 1;
    END IF;
  END IF;

  IF NEW.provider_authorization_code IS NOT NULL
    OR NEW.failure_message IS NOT NULL
  THEN
    RAISE EXCEPTION 'Raw provider fields cannot be stored on managed payments'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.provider_transaction_reference IS NOT NULL
    AND NEW.provider_transaction_reference !~ '^[!-~]{1,255}$'
  THEN
    RAISE EXCEPTION 'Invalid normalized provider transaction reference'
      USING ERRCODE = '23514';
  END IF;

  IF (
    NEW.status IN ('created', 'pending', 'succeeded', 'failed', 'canceled')
    AND NEW.amount_refunded_minor <> 0
  ) OR (
    NEW.status = 'partially_refunded'
    AND (
      NEW.amount_refunded_minor <= 0
      OR NEW.amount_refunded_minor >= NEW.amount_minor
    )
  ) OR (
    NEW.status = 'refunded'
    AND NEW.amount_refunded_minor <> NEW.amount_minor
  ) THEN
    RAISE EXCEPTION 'Payment status does not match its refunded total'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('created', 'pending') THEN
    IF NEW.provider_transaction_reference IS NOT NULL
      OR NEW.succeeded_at IS NOT NULL
      OR NEW.failure_code IS NOT NULL
      OR NEW.capture_transaction_id IS NOT NULL
      OR NEW.confirmed_at IS NOT NULL
      OR NEW.outcome_source IS NOT NULL
    THEN
      RAISE EXCEPTION
        'Unconfirmed payment cannot contain terminal outcome metadata'
        USING ERRCODE = '23514';
    END IF;

  ELSIF NEW.status IN ('succeeded', 'partially_refunded', 'refunded') THEN
    IF NEW.provider_transaction_reference IS NULL
      OR NEW.succeeded_at IS NULL
      OR NOT isfinite(NEW.succeeded_at)
      OR NEW.failure_code IS NOT NULL
      OR NEW.capture_transaction_id IS NULL
      OR NEW.pending_at IS NULL
      OR NEW.confirmed_at IS NULL
      OR NOT isfinite(NEW.confirmed_at)
      OR NEW.outcome_source IS NULL
    THEN
      RAISE EXCEPTION
        'Captured payment requires its original receipt and capture journal'
        USING ERRCODE = '23514';
    END IF;

  ELSIF NEW.status IN ('failed', 'canceled') THEN
    IF NEW.succeeded_at IS NOT NULL
      OR NEW.capture_transaction_id IS NOT NULL
      OR NEW.pending_at IS NULL
      OR NEW.confirmed_at IS NULL
      OR NOT isfinite(NEW.confirmed_at)
      OR NEW.outcome_source IS NULL
      OR NEW.failure_code IS NULL
      OR (
        NEW.status = 'failed'
        AND NEW.failure_code NOT IN (
          'declined',
          'insufficient_funds',
          'authentication_failed',
          'expired',
          'provider_rejected'
        )
      )
      OR (
        NEW.status = 'canceled'
        AND NEW.failure_code NOT IN (
          'customer_canceled',
          'provider_canceled'
        )
      )
    THEN
      RAISE EXCEPTION
        'Non-captured payment requires a definitive normalized outcome'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.payouts_check_completion()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    target_id UUID;
    journal public.ledger_transactions%ROWTYPE;
    payout public.payouts%ROWTYPE;
    entry_count BIGINT;
    reserved_count BIGINT;
    asset_count BIGINT;
    fee_count BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'payouts' THEN target_id := NEW.id;
    ELSE
        IF TG_TABLE_NAME = 'ledger_entries' THEN
            SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
        ELSE journal := NEW; END IF;
        target_id := journal.payout_id;
        IF target_id IS NULL AND journal.reversal_of IS NOT NULL THEN
            SELECT payout_id INTO target_id FROM public.ledger_transactions WHERE id = journal.reversal_of;
        END IF;
    END IF;
    IF target_id IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO payout FROM public.payouts WHERE id = target_id;
    IF NOT FOUND OR payout.request_hash IS NULL THEN RETURN NULL; END IF;

    IF payout.status IN ('processing', 'paid', 'failed') AND payout.processing_started_at IS NULL THEN
        RAISE EXCEPTION 'Payout must be claimed before processing or confirmation' USING ERRCODE = '23514';
    END IF;
    IF payout.status IN ('requested', 'canceled') AND payout.processing_started_at IS NOT NULL THEN
        RAISE EXCEPTION 'Unsent payout cannot have processing history' USING ERRCODE = '23514';
    END IF;
    IF payout.status = 'failed' AND (payout.provider_transfer_reference IS NULL OR payout.failure_reason IS NULL
        OR payout.failure_reason NOT IN ('rejected', 'invalid_destination', 'account_closed',
            'compliance_rejected', 'insufficient_partner_funds', 'transfer_failed')) THEN
        RAISE EXCEPTION 'Failed payout requires a definitive normalized payment_provider result' USING ERRCODE = '23514';
    END IF;

    -- A managed payout has its one hold and, eventually, one terminal journal.
    -- In particular, a payout_paid journal may not commit while still processing.
    IF EXISTS (
        SELECT 1 FROM public.ledger_transactions t WHERE t.payout_id = payout.id
          AND t.id IS DISTINCT FROM payout.reservation_transaction_id
          AND t.id IS DISTINCT FROM payout.completion_transaction_id
    ) THEN
        RAISE EXCEPTION 'Payout journal is not linked to its reservation or completion' USING ERRCODE = '23514';
    END IF;
    IF payout.status <> 'paid' THEN RETURN NULL; END IF;

    SELECT COUNT(*),
      COUNT(*) FILTER (WHERE a.type = 'merchant_reserved' AND a.wallet_id = payout.wallet_id
        AND a.normal_balance = 'credit' AND NOT a.allow_negative AND e.direction = 'debit'
        AND e.amount_minor::numeric = payout.amount_minor::numeric + payout.fee_minor::numeric
        AND e.currency = payout.currency AND a.currency = payout.currency),
      COUNT(*) FILTER (WHERE a.type = 'safeguarding_asset' AND a.payment_provider_id = payout.payment_provider_id
        AND a.wallet_id IS NULL AND a.normal_balance = 'debit' AND NOT a.allow_negative
        AND e.direction = 'credit' AND e.amount_minor = payout.amount_minor
        AND e.currency = payout.currency AND a.currency = payout.currency),
      COUNT(*) FILTER (WHERE a.type = 'fees_revenue' AND a.wallet_id IS NULL AND a.payment_provider_id IS NULL
        AND a.normal_balance = 'credit' AND NOT a.allow_negative
        AND e.direction = 'credit' AND e.amount_minor = payout.fee_minor
        AND e.currency = payout.currency AND a.currency = payout.currency)
      INTO entry_count, reserved_count, asset_count, fee_count
    FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = payout.completion_transaction_id;
    IF reserved_count <> 1 OR asset_count <> 1 OR
        (payout.fee_minor = 0 AND (entry_count <> 2 OR fee_count <> 0)) OR
        (payout.fee_minor > 0 AND (entry_count <> 3 OR fee_count <> 1)) THEN
        RAISE EXCEPTION 'Paid payout journal must consume its exact hold, payment_provider principal and fee'
            USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $function$
;

CREATE OR REPLACE FUNCTION public.payouts_check_reservation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    target_id UUID;
    journal public.ledger_transactions%ROWTYPE;
    payout public.payouts%ROWTYPE;
    total NUMERIC;
    matching_entries BIGINT;
    entry_count BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'payouts' THEN
        target_id := NEW.id;
    ELSE
        IF TG_TABLE_NAME = 'ledger_entries' THEN
            SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
        ELSE
            journal := NEW;
        END IF;
        target_id := journal.payout_id;
        IF target_id IS NULL AND journal.reversal_of IS NOT NULL THEN
            SELECT payout_id INTO target_id FROM public.ledger_transactions WHERE id = journal.reversal_of;
        END IF;
    END IF;
    IF target_id IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO payout FROM public.payouts WHERE id = target_id;
    IF NOT FOUND OR payout.request_hash IS NULL THEN RETURN NULL; END IF;

    IF payout.reservation_transaction_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.ledger_transactions
        WHERE id = payout.reservation_transaction_id AND payout_id = payout.id
          AND merchant_id = payout.merchant_id AND type = 'payout_requested'
    ) THEN
        RAISE EXCEPTION 'Payout requires its own reservation journal' USING ERRCODE = '23514';
    END IF;

    total := payout.amount_minor::numeric + payout.fee_minor::numeric;
    SELECT COUNT(*), COUNT(*) FILTER (
        WHERE e.currency = payout.currency AND e.amount_minor::numeric = total
          AND a.wallet_id = payout.wallet_id AND a.currency = payout.currency
          AND a.normal_balance = 'credit' AND NOT a.allow_negative
          AND ((a.type = 'merchant_available' AND e.direction = 'debit')
            OR (a.type = 'merchant_reserved' AND e.direction = 'credit'))
    ) INTO entry_count, matching_entries
    FROM public.ledger_entries AS e JOIN public.ledger_accounts AS a ON a.id = e.account_id
    WHERE e.transaction_id = payout.reservation_transaction_id;
    IF entry_count <> 2 OR matching_entries <> 2 THEN
        RAISE EXCEPTION 'Payout reservation must move the exact total from available to reserved'
            USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.ledger_transactions
        WHERE payout_id = payout.id AND type = 'payout_requested'
          AND id <> payout.reservation_transaction_id
    ) THEN
        RAISE EXCEPTION 'Payout cannot have another reservation journal' USING ERRCODE = '23514';
    END IF;

    IF payout.status IN ('requested', 'processing') THEN
        IF payout.completion_transaction_id IS NOT NULL OR EXISTS (
            SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.reservation_transaction_id
        ) THEN
            RAISE EXCEPTION 'Active payout reservation cannot be released' USING ERRCODE = '23514';
        END IF;
    ELSIF payout.status IN ('failed', 'canceled') THEN
        IF payout.completion_transaction_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.ledger_transactions
            WHERE id = payout.completion_transaction_id AND payout_id = payout.id
              AND reversal_of = payout.reservation_transaction_id
        ) THEN
            RAISE EXCEPTION 'Released payout requires an exact reversal of its reservation'
                USING ERRCODE = '23514';
        END IF;
    ELSE
        IF payout.paid_at IS NULL OR payout.provider_transfer_reference IS NULL OR payout.completion_transaction_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.ledger_transactions
            WHERE id = payout.completion_transaction_id AND payout_id = payout.id AND type = 'payout_paid'
        ) THEN
            RAISE EXCEPTION 'Paid payout requires payment_provider confirmation and a completion journal'
                USING ERRCODE = '23514';
        END IF;
        IF EXISTS (SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.reservation_transaction_id) THEN
            RAISE EXCEPTION 'Paid payout reservation cannot also be reversed' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF payout.completion_transaction_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.completion_transaction_id
    ) THEN
        RAISE EXCEPTION 'Payout completion cannot be reversed independently' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $function$
;

CREATE OR REPLACE FUNCTION public.payouts_preserve_intent()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.request_hash IS NULL OR NEW.payment_provider_id IS NULL
            OR NEW.provider_account_id IS NULL OR NEW.account_verification_id IS NULL THEN
            RAISE EXCEPTION 'New payouts require routing, verification and request metadata'
                USING ERRCODE = '23514';
        END IF;
        IF NEW.status <> 'requested' OR NEW.provider_transfer_reference IS NOT NULL OR NEW.paid_at IS NOT NULL THEN
            RAISE EXCEPTION 'New payouts must start as unsent requests' USING ERRCODE = '23514';
        END IF;
        NEW.requested_at := statement_timestamp();
        NEW.updated_at := statement_timestamp();
        RETURN NEW;
    END IF;

    IF ROW(NEW.id, NEW.merchant_id, NEW.wallet_id, NEW.account_id, NEW.currency, NEW.amount_minor, NEW.fee_minor, NEW.idempotency_key,
           NEW.payment_provider_id, NEW.provider_account_id, NEW.account_verification_id,
           NEW.request_hash, NEW.requested_at)
       IS DISTINCT FROM
       ROW(OLD.id, OLD.merchant_id, OLD.wallet_id, OLD.account_id, OLD.currency, OLD.amount_minor, OLD.fee_minor, OLD.idempotency_key,
           OLD.payment_provider_id, OLD.provider_account_id, OLD.account_verification_id,
           OLD.request_hash, OLD.requested_at) THEN
        RAISE EXCEPTION 'Payout intent and destination are immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.reservation_transaction_id IS NOT NULL
        AND NEW.reservation_transaction_id IS DISTINCT FROM OLD.reservation_transaction_id THEN
        RAISE EXCEPTION 'Payout reservation reference is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.completion_transaction_id IS NOT NULL
        AND NEW.completion_transaction_id IS DISTINCT FROM OLD.completion_transaction_id THEN
        RAISE EXCEPTION 'Payout completion reference is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.provider_transfer_reference IS NOT NULL AND NEW.provider_transfer_reference IS DISTINCT FROM OLD.provider_transfer_reference THEN
        RAISE EXCEPTION 'Payout payment_provider reference is immutable' USING ERRCODE = '23514';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
        (OLD.status = 'requested' AND NEW.status IN ('processing', 'failed', 'canceled')) OR
        (OLD.status = 'processing' AND NEW.status IN ('paid', 'failed'))
    ) THEN
        RAISE EXCEPTION 'Invalid payout status transition' USING ERRCODE = '23514';
    END IF;
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.plans_preserve_identity()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF (NEW.id, NEW.product_id, NEW.merchant_id, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.product_id, OLD.merchant_id, OLD.created_at) THEN
    RAISE EXCEPTION 'Plan identity and product scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.product_prices_preserve_identity()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF (
    NEW.id, NEW.product_id, NEW.merchant_id, NEW.currency,
    NEW.unit_amount_minor, NEW.plan_id, NEW.pricing_type,
    NEW.billing_interval, NEW.interval_count, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.product_id, OLD.merchant_id, OLD.currency,
    OLD.unit_amount_minor, OLD.plan_id, OLD.pricing_type,
    OLD.billing_interval, OLD.interval_count, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Price identity, amount and billing terms are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.products_preserve_identity()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF (NEW.id, NEW.merchant_id, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.merchant_id, OLD.created_at) THEN
    RAISE EXCEPTION 'Product identity and scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.refunds_check_reservation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  payment_key UUID;
  payment_row public.payments%ROWTYPE;
  refund_row public.refunds%ROWTYPE;
  journal public.ledger_transactions%ROWTYPE;
  committed_amount NUMERIC;
  succeeded_amount NUMERIC;
  expected_status public.payment_status;
  entry_count BIGINT;
  available_count BIGINT;
  reserved_count BIGINT;
  safeguard_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'refunds' THEN
    payment_key := NEW.payment_id;
  ELSIF TG_TABLE_NAME = 'payments' THEN
    payment_key := NEW.id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      SELECT *
      INTO journal
      FROM public.ledger_transactions
      WHERE id = NEW.transaction_id;
    ELSE
      journal := NEW;
    END IF;

    IF journal.type = 'refund' AND journal.refund_id IS NULL THEN
      RAISE EXCEPTION 'Refund journal requires its refund reference'
        USING ERRCODE = '23514';
    END IF;

    -- Resolve reversals through their original journal first.
    -- This also detects reversals that omit or change refund references.
    IF journal.reversal_of IS NOT NULL THEN
      SELECT r.payment_id
      INTO payment_key
      FROM public.ledger_transactions original
      JOIN public.refunds r ON r.id = original.refund_id
      WHERE original.id = journal.reversal_of;
    END IF;

    IF payment_key IS NULL AND journal.refund_id IS NOT NULL THEN
      SELECT r.payment_id
      INTO payment_key
      FROM public.refunds r
      WHERE r.id = journal.refund_id;
    END IF;

    IF payment_key IS NULL THEN
      payment_key := journal.payment_id;
    END IF;
  END IF;

  IF payment_key IS NULL THEN
    RETURN NULL;
  END IF;

  -- Serialize accounting checks on the owning payment.
  SELECT *
  INTO payment_row
  FROM public.payments
  WHERE id = payment_key
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.refunds r
    WHERE r.payment_id = payment_key
      AND r.request_hash IS NOT NULL
  ) THEN
    RETURN NULL;
  END IF;

  IF payment_row.request_hash IS NULL
    OR payment_row.capture_transaction_id IS NULL
  THEN
    RAISE EXCEPTION 'Managed refunds require a managed captured payment'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.refunds r
    WHERE r.payment_id = payment_key
      AND r.request_hash IS NULL
  ) THEN
    RAISE EXCEPTION
      'Historical refunds require reconciliation before managed refunds'
      USING ERRCODE = '23514';
  END IF;

  SELECT
    COALESCE(
      SUM(r.amount_minor) FILTER (
        WHERE r.status IN (
          'requested',
          'processing',
          'pending',
          'succeeded'
        )
      ),
      0
    ),
    COALESCE(
      SUM(r.amount_minor) FILTER (
        WHERE r.status = 'succeeded'
      ),
      0
    )
  INTO committed_amount, succeeded_amount
  FROM public.refunds r
  WHERE r.payment_id = payment_key;

  IF committed_amount > payment_row.amount_minor::numeric THEN
    RAISE EXCEPTION 'Refund obligations exceed the original payment principal'
      USING ERRCODE = '23514';
  END IF;

  expected_status := (
    CASE
      WHEN succeeded_amount = 0 THEN 'succeeded'
      WHEN succeeded_amount = payment_row.amount_minor::numeric
        THEN 'refunded'
      ELSE 'partially_refunded'
    END
  )::public.payment_status;

  IF payment_row.amount_refunded_minor::numeric
      IS DISTINCT FROM succeeded_amount
    OR payment_row.status IS DISTINCT FROM expected_status
  THEN
    RAISE EXCEPTION
      'Payment refund total and status must match successful refunds'
      USING ERRCODE = '23514';
  END IF;

  FOR refund_row IN
    SELECT r.*
    FROM public.refunds r
    WHERE r.payment_id = payment_key
      AND r.request_hash IS NOT NULL
    ORDER BY r.id
  LOOP
    IF ROW(
      refund_row.merchant_id,
      refund_row.currency,
      refund_row.payment_provider_id,
      refund_row.wallet_id,
      refund_row.provider_account_id
    ) IS DISTINCT FROM ROW(
      payment_row.merchant_id,
      payment_row.currency,
      payment_row.payment_provider_id,
      payment_row.wallet_id,
      payment_row.provider_account_id
    ) THEN
      RAISE EXCEPTION 'Refund routing must match its original payment'
        USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.settlement_lines line
      JOIN public.settlements header
        ON header.id = line.settlement_id
      WHERE line.payment_id = payment_key
        AND line.posting_transaction_id IS NOT NULL
        AND line.matched
        AND line.amount_minor = payment_row.amount_minor
        AND line.provider_transaction_reference
          IS NOT DISTINCT FROM payment_row.provider_transaction_reference
        AND header.request_hash IS NOT NULL
        AND header.merchant_id = refund_row.merchant_id
        AND header.currency = refund_row.currency
        AND header.payment_provider_id = refund_row.payment_provider_id
        AND header.wallet_id = refund_row.wallet_id
        AND header.provider_account_id
          = refund_row.provider_account_id
    ) THEN
      RAISE EXCEPTION 'Refund requires its original fully settled payment'
        USING ERRCODE = '23514';
    END IF;

    IF refund_row.reservation_transaction_id IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.id = refund_row.reservation_transaction_id
          AND t.refund_id = refund_row.id
          AND t.payment_id = payment_key
          AND t.merchant_id = refund_row.merchant_id
          AND t.type = 'hold'
          AND t.reversal_of IS NULL
          AND t.payout_id IS NULL
      )
    THEN
      RAISE EXCEPTION 'Refund requires its own reservation journal'
        USING ERRCODE = '23514';
    END IF;

    SELECT
      COUNT(*),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_available'
          AND a.wallet_id = refund_row.wallet_id
          AND a.currency = refund_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.currency = refund_row.currency
          AND e.direction = 'debit'
          AND e.amount_minor = refund_row.amount_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_reserved'
          AND a.wallet_id = refund_row.wallet_id
          AND a.currency = refund_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.currency = refund_row.currency
          AND e.direction = 'credit'
          AND e.amount_minor = refund_row.amount_minor
      )
    INTO entry_count, available_count, reserved_count
    FROM public.ledger_entries e
    JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = refund_row.reservation_transaction_id;

    IF entry_count <> 2
      OR available_count <> 1
      OR reserved_count <> 1
    THEN
      RAISE EXCEPTION
        'Refund reservation must move its exact principal from available to reserved'
        USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.refund_id = refund_row.id
        AND t.id IS DISTINCT FROM refund_row.reservation_transaction_id
        AND t.id IS DISTINCT FROM refund_row.completion_transaction_id
    ) OR EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.reversal_of = refund_row.reservation_transaction_id
        AND t.id IS DISTINCT FROM refund_row.completion_transaction_id
    ) THEN
      RAISE EXCEPTION
        'Refund journals must link to their reservation or completion'
        USING ERRCODE = '23514';
    END IF;

    IF refund_row.status IN ('requested', 'processing', 'pending') THEN
      IF refund_row.completion_transaction_id IS NOT NULL
        OR EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.reversal_of = refund_row.reservation_transaction_id
        )
      THEN
        RAISE EXCEPTION 'Unfinished refund must retain its reservation'
          USING ERRCODE = '23514';
      END IF;

    ELSIF refund_row.status IN ('failed', 'canceled') THEN
      IF refund_row.completion_transaction_id IS NULL
        OR NOT EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.id = refund_row.completion_transaction_id
            AND t.refund_id = refund_row.id
            AND t.payment_id = payment_key
            AND t.merchant_id = refund_row.merchant_id
            AND t.type = 'adjustment'
            AND t.reversal_of = refund_row.reservation_transaction_id
            AND t.payout_id IS NULL
        )
      THEN
        RAISE EXCEPTION
          'Failed or canceled refund requires its exact reservation reversal'
          USING ERRCODE = '23514';
      END IF;

      -- Existing ledger_check_reversal() independently verifies that
      -- every reversal entry exactly inverts the original hold.

    ELSIF refund_row.status = 'succeeded' THEN
      IF refund_row.completion_transaction_id IS NULL
        OR NOT EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.id = refund_row.completion_transaction_id
            AND t.refund_id = refund_row.id
            AND t.payment_id = payment_key
            AND t.merchant_id = refund_row.merchant_id
            AND t.type = 'refund'
            AND t.reversal_of IS NULL
            AND t.payout_id IS NULL
        )
        OR EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.reversal_of = refund_row.reservation_transaction_id
        )
      THEN
        RAISE EXCEPTION
          'Successful refund requires its completion journal and an unreversed hold'
          USING ERRCODE = '23514';
      END IF;

      SELECT
        COUNT(*),
        COUNT(*) FILTER (
          WHERE a.type = 'merchant_reserved'
            AND a.wallet_id = refund_row.wallet_id
            AND a.currency = refund_row.currency
            AND a.normal_balance = 'credit'
            AND NOT a.allow_negative
            AND e.currency = refund_row.currency
            AND e.direction = 'debit'
            AND e.amount_minor = refund_row.amount_minor
        ),
        COUNT(*) FILTER (
          WHERE a.type = 'safeguarding_asset'
            AND a.payment_provider_id = refund_row.payment_provider_id
            AND a.wallet_id IS NULL
            AND a.currency = refund_row.currency
            AND a.normal_balance = 'debit'
            AND NOT a.allow_negative
            AND e.currency = refund_row.currency
            AND e.direction = 'credit'
            AND e.amount_minor = refund_row.amount_minor
        )
      INTO entry_count, reserved_count, safeguard_count
      FROM public.ledger_entries e
      JOIN public.ledger_accounts a ON a.id = e.account_id
      WHERE e.transaction_id = refund_row.completion_transaction_id;

      IF entry_count <> 2
        OR reserved_count <> 1
        OR safeguard_count <> 1
      THEN
        RAISE EXCEPTION
          'Successful refund must debit reserved principal and credit the original provider safeguard'
          USING ERRCODE = '23514';
      END IF;

    ELSE
      RAISE EXCEPTION 'Unsupported managed refund status'
        USING ERRCODE = '23514';
    END IF;

    IF refund_row.completion_transaction_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.reversal_of = refund_row.completion_transaction_id
      )
    THEN
      RAISE EXCEPTION
        'Refund completion cannot be reversed independently'
        USING ERRCODE = '23514';
    END IF;
  END LOOP;

  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.refunds_preserve_request()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Refund history cannot be deleted'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.request_hash IS NULL
      OR NEW.idempotency_key IS NULL
      OR NEW.merchant_id IS NULL
      OR NEW.currency IS NULL
      OR NEW.payment_provider_id IS NULL
      OR NEW.wallet_id IS NULL
      OR NEW.provider_account_id IS NULL
      OR NEW.status <> 'requested'
      OR NEW.reason IS NULL
      OR NEW.reason NOT IN (
        'requested_by_customer',
        'duplicate',
        'fraudulent'
      )
    THEN
      RAISE EXCEPTION
        'New refunds require normalized intent and pinned payment routing'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.reservation_transaction_id IS NOT NULL
      OR NEW.completion_transaction_id IS NOT NULL
      OR NEW.processing_started_at IS NOT NULL
      OR NEW.provider_refund_reference IS NOT NULL
      OR NEW.submitted_at IS NOT NULL
      OR NEW.succeeded_at IS NOT NULL
      OR NEW.failed_at IS NOT NULL
      OR NEW.failure_code IS NOT NULL
    THEN
      RAISE EXCEPTION
        'New refunds must start without journals or processing metadata'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := clock_timestamp();
    NEW.updated_at := NEW.created_at;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id,
    NEW.payment_id,
    NEW.merchant_id,
    NEW.currency,
    NEW.payment_provider_id,
    NEW.wallet_id,
    NEW.provider_account_id,
    NEW.amount_minor,
    NEW.reason,
    NEW.idempotency_key,
    NEW.request_hash,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.payment_id,
    OLD.merchant_id,
    OLD.currency,
    OLD.payment_provider_id,
    OLD.wallet_id,
    OLD.provider_account_id,
    OLD.amount_minor,
    OLD.reason,
    OLD.idempotency_key,
    OLD.request_hash,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Refund intent and routing are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.request_hash IS NULL THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION
        'Historical refunds require a separate reconciliation workflow'
        USING ERRCODE = '23514';
    END IF;

    RETURN OLD;
  END IF;

  IF OLD.status IN ('succeeded', 'failed', 'canceled') THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Refund terminal outcomes are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN OLD;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
    AND NOT (
      (
        OLD.status = 'requested'
        AND NEW.status IN ('processing', 'canceled')
      )
      OR (
        OLD.status = 'processing'
        AND NEW.status IN ('pending', 'succeeded', 'failed')
      )
      OR (
        OLD.status = 'pending'
        AND NEW.status IN ('succeeded', 'failed')
      )
    )
  THEN
    RAISE EXCEPTION 'Invalid refund lifecycle transition'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.reservation_transaction_id IS NOT NULL
    AND NEW.reservation_transaction_id
      IS DISTINCT FROM OLD.reservation_transaction_id
  THEN
    RAISE EXCEPTION 'Refund reservation journal is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status <> 'requested'
    AND OLD.reservation_transaction_id IS NULL
  THEN
    RAISE EXCEPTION
      'Refund requires a reservation before leaving requested status'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('succeeded', 'failed', 'canceled') THEN
    IF NEW.completion_transaction_id IS NULL THEN
      RAISE EXCEPTION 'Terminal refund requires its completion journal'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.completion_transaction_id IS NOT NULL THEN
    RAISE EXCEPTION 'Unfinished refund cannot have a completion journal'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'requested' AND NEW.status = 'processing' THEN
    NEW.processing_started_at := clock_timestamp();
  ELSIF NEW.processing_started_at
    IS DISTINCT FROM OLD.processing_started_at
  THEN
    RAISE EXCEPTION 'Refund processing timestamp is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.provider_refund_reference
    IS DISTINCT FROM OLD.provider_refund_reference
  THEN
    IF OLD.provider_refund_reference IS NOT NULL
      OR OLD.status NOT IN ('processing', 'pending')
    THEN
      RAISE EXCEPTION
        'Refund reference can only be assigned once after processing starts'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF OLD.provider_refund_reference IS NULL
    AND NEW.provider_refund_reference IS NOT NULL
  THEN
    NEW.submitted_at := clock_timestamp();
  ELSIF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
    RAISE EXCEPTION 'Refund submission timestamp is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'failed' THEN
    NEW.failed_at := clock_timestamp();
  ELSIF NEW.failed_at IS DISTINCT FROM OLD.failed_at THEN
    RAISE EXCEPTION
      'Refund failure timestamp requires a definitive failed outcome'
      USING ERRCODE = '23514';
  END IF;

  IF NEW IS NOT DISTINCT FROM OLD THEN
    RETURN OLD;
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.review_payment_capture(payment_key uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE
    payment public.payments%ROWTYPE;
    review_reason TEXT;
    wallet_key UUID;
BEGIN
    SELECT * INTO payment FROM public.payments WHERE id = payment_key;
    IF NOT FOUND OR payment.request_hash IS NULL OR payment.status <> 'succeeded' THEN RETURN; END IF;
    -- Record confirmed funds even after a limit/tier change; pending funds stay
    -- non-withdrawable and an active wallet freezes for review. Never erase money.
    review_reason := public.payment_capacity_error(payment.wallet_id, NULL, 0, FALSE);
    IF review_reason IS NULL AND EXISTS (SELECT 1 FROM public.wallets w
      JOIN public.wallet_tier_limits l ON l.tier = w.tier
      WHERE w.id = payment.wallet_id AND payment.amount_minor > l.max_single_txn_minor) THEN
        review_reason := 'single_transaction_limit';
    END IF;
    IF review_reason IS NOT NULL THEN
      UPDATE public.wallets SET status = 'frozen', frozen_reason = 'payment_limit_review', updated_at = statement_timestamp()
        WHERE id = payment.wallet_id AND status = 'active' RETURNING id INTO wallet_key;
      IF FOUND THEN
        INSERT INTO public.audit_logs(merchant_id, actor, action, target, data)
          VALUES(payment.merchant_id, 'system:api', 'wallet.limit_review_required', 'wallet:' || wallet_key::text,
            jsonb_build_object());
      END IF;
    END IF;
END $function$
;

CREATE OR REPLACE FUNCTION public.settlements_check_posting()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  settlement_key UUID;
  settlement_row public.settlements%ROWTYPE;
  line_row public.settlement_lines%ROWTYPE;
  payment_row public.payments%ROWTYPE;
  journal public.ledger_transactions%ROWTYPE;
  line_count BIGINT;
  gross_amount NUMERIC;
  fee_amount NUMERIC;
  entry_count BIGINT;
  receivable_count BIGINT;
  safeguard_count BIGINT;
  pending_count BIGINT;
  available_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'settlements' THEN
    settlement_key := NEW.id;
  ELSIF TG_TABLE_NAME = 'settlement_lines' THEN
    settlement_key := NEW.settlement_id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      SELECT *
      INTO journal
      FROM public.ledger_transactions
      WHERE id = NEW.transaction_id;
    ELSE
      journal := NEW;
    END IF;

    IF journal.type = 'payment_settled' AND (
      journal.payment_id IS NULL
      OR journal.refund_id IS NOT NULL
      OR journal.payout_id IS NOT NULL
      OR journal.reversal_of IS NOT NULL
    ) THEN
      RAISE EXCEPTION
        'Settlement journal requires only its original payment reference'
        USING ERRCODE = '23514';
    END IF;

    -- Resolve reversals through the original settlement journal.
    IF journal.reversal_of IS NOT NULL THEN
      SELECT line.settlement_id
      INTO settlement_key
      FROM public.settlement_lines line
      WHERE line.posting_transaction_id = journal.reversal_of;
    END IF;

    IF settlement_key IS NULL THEN
      SELECT line.settlement_id
      INTO settlement_key
      FROM public.settlement_lines line
      WHERE line.posting_transaction_id = journal.id;
    END IF;

    IF settlement_key IS NULL AND journal.type = 'payment_settled' THEN
      RAISE EXCEPTION
        'Settlement journal must link to one confirmed settlement line'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF settlement_key IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO settlement_row
  FROM public.settlements
  WHERE id = settlement_key;

  IF NOT FOUND OR settlement_row.request_hash IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    COUNT(*),
    COALESCE(SUM(line.amount_minor), 0),
    COALESCE(SUM(line.fee_minor), 0)
  INTO line_count, gross_amount, fee_amount
  FROM public.settlement_lines line
  WHERE line.settlement_id = settlement_key;

  IF line_count < 1
    OR line_count > 50
    OR gross_amount <> settlement_row.gross_minor
    OR fee_amount <> settlement_row.fees_minor
    OR gross_amount - fee_amount <> settlement_row.net_minor
  THEN
    RAISE EXCEPTION
      'Settlement totals must exactly match 1-50 full payment lines'
      USING ERRCODE = '23514';
  END IF;

  FOR line_row IN
    SELECT line.*
    FROM public.settlement_lines line
    WHERE line.settlement_id = settlement_key
    ORDER BY line.payment_id
  LOOP
    SELECT *
    INTO payment_row
    FROM public.payments
    WHERE id = line_row.payment_id;

    IF NOT FOUND
      OR payment_row.request_hash IS NULL
      OR payment_row.capture_transaction_id IS NULL
      OR payment_row.status NOT IN (
        'succeeded',
        'partially_refunded',
        'refunded'
      )
      OR ROW(
        payment_row.merchant_id,
        payment_row.payment_provider_id,
        payment_row.currency,
        payment_row.wallet_id,
        payment_row.provider_account_id,
        payment_row.provider_transaction_reference,
        payment_row.amount_minor
      ) IS DISTINCT FROM ROW(
        settlement_row.merchant_id,
        settlement_row.payment_provider_id,
        settlement_row.currency,
        settlement_row.wallet_id,
        settlement_row.provider_account_id,
        line_row.provider_transaction_reference,
        line_row.amount_minor
      )
    THEN
      RAISE EXCEPTION
        'Settlement line must match its original captured payment and routing'
        USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.settlement_lines other_line
      WHERE other_line.payment_id = line_row.payment_id
        AND other_line.id <> line_row.id
    ) THEN
      RAISE EXCEPTION
        'Payment already appears in settlement history'
        USING ERRCODE = '23514';
    END IF;

    IF line_row.posting_transaction_id IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.id = line_row.posting_transaction_id
          AND t.type = 'payment_settled'
          AND t.payment_id = line_row.payment_id
          AND t.merchant_id = settlement_row.merchant_id
          AND t.reversal_of IS NULL
          AND t.refund_id IS NULL
          AND t.payout_id IS NULL
      )
      OR EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.reversal_of = line_row.posting_transaction_id
      )
    THEN
      RAISE EXCEPTION
        'Settlement requires its immutable original posting journal'
        USING ERRCODE = '23514';
    END IF;

    SELECT
      COUNT(*),
      COUNT(*) FILTER (
        WHERE a.type = 'payment_provider_receivable'
          AND a.payment_provider_id = settlement_row.payment_provider_id
          AND a.wallet_id IS NULL
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'debit'
          AND NOT a.allow_negative
          AND e.direction = 'credit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'safeguarding_asset'
          AND a.payment_provider_id = settlement_row.payment_provider_id
          AND a.wallet_id IS NULL
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'debit'
          AND NOT a.allow_negative
          AND e.direction = 'debit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor - line_row.fee_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_pending'
          AND a.wallet_id = settlement_row.wallet_id
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.direction = 'debit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_available'
          AND a.wallet_id = settlement_row.wallet_id
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.direction = 'credit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor - line_row.fee_minor
      )
    INTO
      entry_count,
      receivable_count,
      safeguard_count,
      pending_count,
      available_count
    FROM public.ledger_entries e
    JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = line_row.posting_transaction_id;

    IF entry_count <> 4
      OR receivable_count <> 1
      OR safeguard_count <> 1
      OR pending_count <> 1
      OR available_count <> 1
    THEN
      RAISE EXCEPTION
        'Settlement must preserve its exact gross receivable/pending and net safeguard/available postings'
        USING ERRCODE = '23514';
    END IF;
  END LOOP;

  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.settlements_guard_confirmation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    header public.settlements%ROWTYPE;
BEGIN
    IF TG_OP <> 'INSERT' THEN
      RAISE EXCEPTION 'Settlement history is immutable; corrections require a separate accounting workflow' USING ERRCODE = '23514';
    END IF;
    IF TG_TABLE_NAME = 'settlements' THEN
      IF NEW.request_hash IS NULL OR NEW.wallet_id IS NULL OR NEW.provider_account_id IS NULL
        OR NEW.provider_reference IS NULL OR NEW.provider_reference !~ '^[!-~]{1,255}$'
        OR NEW.confirmation_source IS NULL OR NEW.confirmation_source NOT IN ('provider_report', 'partner_report', 'reconciliation')
        OR NEW.settled_at IS NULL OR NOT isfinite(NEW.settled_at)
        OR NOT isfinite(NEW.period_start) OR NOT isfinite(NEW.period_end) OR NEW.period_start > NEW.period_end
        OR NEW.gross_minor <= 0 OR NEW.fees_minor < 0 OR NEW.net_minor <= 0 OR NEW.report_file_key IS NOT NULL THEN
        RAISE EXCEPTION 'New settlements require normalized confirmed totals, routing and references' USING ERRCODE = '23514';
      END IF;
      NEW.created_at := statement_timestamp();
    ELSE
      SELECT * INTO header FROM public.settlements WHERE id = NEW.settlement_id FOR KEY SHARE;
      IF NOT FOUND OR header.request_hash IS NULL OR NEW.payment_id IS NULL OR NOT NEW.matched
        OR NEW.posting_transaction_id IS NULL OR NEW.amount_minor <= 0 OR NEW.fee_minor < 0
        OR NEW.fee_minor >= NEW.amount_minor THEN
        RAISE EXCEPTION 'Settlement lines require a matched full payment and its journal' USING ERRCODE = '23514';
      END IF;
    END IF;
    RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.subscriptions_preserve_contract()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.canceled_at IS NOT NULL THEN
      RAISE EXCEPTION 'Subscriptions must start pending'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF (
    NEW.id, NEW.merchant_id, NEW.customer_id, NEW.currency, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.merchant_id, OLD.customer_id, OLD.currency, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Subscription identity and customer scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF (NEW.price_id, NEW.quantity, NEW.billing_anchor_at)
     IS DISTINCT FROM
     (OLD.price_id, OLD.quantity, OLD.billing_anchor_at)
     AND NEW.current_period_start = OLD.current_period_start THEN
    RAISE EXCEPTION 'Price changes require a new billing period'
      USING ERRCODE = '23514';
  END IF;

  IF (NEW.current_period_start, NEW.current_period_end)
     IS DISTINCT FROM
     (OLD.current_period_start, OLD.current_period_end) THEN
    IF OLD.status = 'canceled'
      OR OLD.cancel_at_period_end
      OR NEW.current_period_start < OLD.current_period_end THEN
      RAISE EXCEPTION 'Subscription periods cannot overlap or advance after cancellation'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status = 'pending' AND NEW.status IN ('active', 'canceled'))
    OR
    (OLD.status = 'active' AND NEW.status IN ('past_due', 'paused', 'canceled'))
    OR
    (OLD.status = 'past_due' AND NEW.status IN ('active', 'paused', 'canceled'))
    OR
    (OLD.status = 'paused' AND NEW.status IN ('active', 'canceled'))
  ) THEN
    RAISE EXCEPTION 'Invalid subscription status transition'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'canceled' AND OLD.status <> 'canceled' THEN
    NEW.canceled_at := clock_timestamp();
    NEW.cancel_at_period_end := false;
    NEW.next_invoice_at := NULL;
  ELSIF NEW.canceled_at IS DISTINCT FROM OLD.canceled_at THEN
    RAISE EXCEPTION 'Subscription cancellation timestamp is managed by the database'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, clock_timestamp());
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.tax_rates_preserve_definition()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF (
    NEW.id,
    NEW.merchant_id,
    NEW.percentage,
    NEW.inclusive,
    NEW.country,
    NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id,
    OLD.merchant_id,
    OLD.percentage,
    OLD.inclusive,
    OLD.country,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION
      'Tax rate identity, scope, percentage, inclusion and country are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    statement_timestamp()
  );

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.wallet_preserve_identity()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    IF ROW(NEW.id, NEW.merchant_id, NEW.currency)
        IS DISTINCT FROM ROW(OLD.id, OLD.merchant_id, OLD.currency)
    THEN
        RAISE EXCEPTION 'Wallet identity, owner and currency are immutable'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END $function$
;


CREATE OR REPLACE FUNCTION public.notify_verification_case_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'resource_changes',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', 'verification_case',
      'merchantId', NEW.merchant_id,
      'providerEnvironment', NEW.provider_environment,
      'resourceId', NEW.id
    )::text
  );

  RETURN NULL;
END;
$function$
;

-- 9. Derived wallet balance view.
CREATE VIEW public.wallet_balances AS
SELECT
  w.id AS wallet_id,
  w.merchant_id,
  w.currency,
  w.tier,
  w.status,
  COALESCE(max(b.balance_minor) FILTER (WHERE a.type = 'merchant_available'), 0::bigint)
    AS available_minor,
  COALESCE(max(b.balance_minor) FILTER (WHERE a.type = 'merchant_pending'), 0::bigint)
    AS pending_minor,
  COALESCE(max(b.balance_minor) FILTER (WHERE a.type = 'merchant_reserved'), 0::bigint)
    AS reserved_minor
FROM public.wallets AS w
LEFT JOIN public.ledger_accounts AS a ON a.wallet_id = w.id
LEFT JOIN public.account_balances AS b ON b.account_id = a.id
GROUP BY w.id;

-- 10. The partition type itself.
DROP TYPE public.env_mode;

COMMENT ON COLUMN public.accounts.verified IS
  '@deprecated Legacy flag only. Payout eligibility requires a matching payment provider account_verifications result and an active account.';
COMMENT ON TABLE public.checkout_origins IS
  'Approved HTTPS checkout return origins, scoped to the merchant.';
COMMENT ON COLUMN public.checkout_sessions.payment_redirect_encrypted IS
  'Encrypted hosted-payment redirect, authenticated to merchant, checkout and payment. Never expose in default projections.';
COMMENT ON TABLE public.invoice_number_counters IS
  'Automatic invoice numbering per merchant. Allocate within the invoice transaction.';
COMMENT ON COLUMN public.kyb_decisions.provider_environment IS
  'Provider provenance (sandbox or production) bound to the evidence case. Sandbox evidence never establishes production approval.';
COMMENT ON TABLE public.merchant_tax_settings IS
  'Merchant tax defaults.';
COMMENT ON TABLE public.products IS
  'Merchant product catalogue, isolated by merchant.';
COMMENT ON TABLE public.tax_rates IS
  'Merchant tax rate catalogue, isolated by merchant.';

ALTER TABLE public.kyb_decisions
  DROP CONSTRAINT kyb_decisions_policy_check,
  ADD CONSTRAINT kyb_decisions_policy_check CHECK (
    jsonb_typeof(policy_snapshot) = 'object'
    AND (policy_snapshot ->> 'policyVersion') IS NOT DISTINCT FROM policy_version
    AND NOT (policy_snapshot ? 'mode')
    AND (policy_snapshot ->> 'providerEnvironment') IS NOT DISTINCT FROM provider_environment
  );
