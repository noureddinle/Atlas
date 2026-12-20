-- Run as the schema owner after migrating. Reconcile grants atomically so a
-- missing table or column leaves the previous permissions intact.
BEGIN;
SET LOCAL ROLE atlas_migrations;
SET LOCAL search_path = public;

-- Remove the previous shared grants, including those on future objects.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES
  FROM atlas_api, atlas_worker, atlas_webhooks;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES
  FROM atlas_api, atlas_worker, atlas_webhooks;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM atlas_api, atlas_worker, atlas_webhooks;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM atlas_api, atlas_worker, atlas_webhooks;

-- Both services post journals, issue invoices and append audit and outbox events.
GRANT SELECT ON
  account_limit_profiles, checkout_line_items, checkout_line_item_taxes, main_account_openings,
  merchant_members, merchant_tax_settings, merchant_verifications, merchants, payment_links,
  payment_providers, plans, product_prices, products, provider_accounts, recipients,
  settlement_lines, settlements, storage_files, tax_rates, wallet_balances, wallet_tier_limits, wallets
  TO atlas_api, atlas_worker;
GRANT SELECT, INSERT ON
  account_balances, audit_logs, earmark_events, events, ledger_accounts, ledger_entries,
  ledger_transactions, payment_events
  TO atlas_api, atlas_worker;
GRANT SELECT, UPDATE ON
  account_applications, checkout_sessions, earmarks, payments, payouts,
  pot_transfers, pots, refunds, subscriptions, verification_cases
  TO atlas_api, atlas_worker;
GRANT SELECT, INSERT, UPDATE ON invoice_items, invoice_number_counters, invoices
  TO atlas_api, atlas_worker;
GRANT SELECT, INSERT, DELETE ON invoice_item_taxes TO atlas_api, atlas_worker;
GRANT USAGE ON SEQUENCE audit_logs_id_seq, earmark_events_id_seq, ledger_entries_id_seq,
  payment_events_id_seq TO atlas_api, atlas_worker;

-- Ledger and capture triggers run with the caller's privileges.
GRANT UPDATE (balance_minor, updated_at) ON account_balances TO atlas_api, atlas_worker;
GRANT UPDATE (status, frozen_reason, updated_at) ON wallets TO atlas_api, atlas_worker;

-- PostgreSQL row locks require UPDATE on at least one column. Keep that
-- permission away from balances, limits, account credentials and posting amounts.
GRANT UPDATE (id) ON account_limit_profiles TO atlas_api, atlas_worker;
GRANT UPDATE (created_at) ON ledger_accounts, provider_accounts TO atlas_api, atlas_worker;
GRANT UPDATE (description) ON ledger_transactions TO atlas_api;
GRANT UPDATE (description) ON wallet_tier_limits TO atlas_api, atlas_worker;
GRANT UPDATE (name) ON payment_providers TO atlas_api, atlas_worker;

-- API requests, identity, authorization, checkout and merchant configuration.
GRANT SELECT ON document_chunks, invoice_payments, kyb_decisions, oauth_client_redirect_uris,
  oauth_clients, payout_returns TO atlas_api;
GRANT SELECT, INSERT ON chat_runs, document_indexes, oauth_access_tokens,
  payment_provider_callbacks, recipient_verifications, verification_webhook_events TO atlas_api;
GRANT INSERT ON account_applications, checkout_line_item_taxes, checkout_line_items,
  checkout_sessions, earmarks, payments, payouts,
  pot_transfers, pots, refunds, subscriptions, verification_cases TO atlas_api;
GRANT INSERT, UPDATE ON merchant_tax_settings, merchants, payment_links, plans, product_prices,
  products, recipients, tax_rates TO atlas_api;
GRANT SELECT, INSERT, UPDATE ON api_keys, auth_sessions, auth_tokens, checkout_origins, customers,
  money_rules, oauth_authorization_codes, oauth_grants, oauth_refresh_tokens,
  recipient_confirmation_challenges, users, webhook_endpoints TO atlas_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON idempotency_keys TO atlas_api;
GRANT INSERT, UPDATE, DELETE ON merchant_members, storage_files TO atlas_api;
GRANT DELETE ON invoice_items TO atlas_api;
GRANT SELECT, UPDATE ON webhook_deliveries TO atlas_api;
GRANT USAGE ON SEQUENCE acquirer_callbacks_id_seq, checkout_line_items_id_seq TO atlas_api;

-- Background processing, recovery, reconciliation and document indexing.
GRANT SELECT (id, user_id, created_at, last_seen_at, idle_expires_at, expires_at, revoked_at)
  ON auth_sessions TO atlas_worker;
GRANT SELECT (id, email, full_name, phone, preferred_lang, email_verified_at, disabled_at,
  password_changed_at, created_at, updated_at) ON users TO atlas_worker;
GRANT SELECT ON customers, money_rules TO atlas_worker;
GRANT SELECT, INSERT ON account_reconciliations, document_chunks, invoice_payments,
  kyb_decisions, payout_returns, reconciliation_runs TO atlas_worker;
GRANT INSERT ON settlement_lines, settlements, wallets TO atlas_worker;
GRANT INSERT, UPDATE ON main_account_openings TO atlas_worker;
GRANT SELECT, UPDATE ON document_indexes, payment_provider_callbacks, recipient_verifications,
  verification_webhook_events TO atlas_worker;
GRANT SELECT, INSERT, UPDATE ON money_rule_runs TO atlas_worker;
GRANT SELECT, UPDATE, DELETE ON chat_runs TO atlas_worker;
GRANT SELECT (id, created_at, locked_at), UPDATE (locked_at), DELETE ON idempotency_keys TO atlas_worker;
GRANT UPDATE (relayed_at) ON events TO atlas_worker;
GRANT USAGE ON SEQUENCE settlement_lines_id_seq TO atlas_worker;

-- Lock catalog rows during billing, rule execution and settlement confirmation.
GRANT UPDATE (updated_at) ON customers, merchants, money_rules, plans, product_prices,
  products, recipients, tax_rates TO atlas_worker;
GRANT UPDATE (created_at) ON payment_links, settlements TO atlas_worker;

-- Reconciliation takes LOCK TABLE ... IN SHARE MODE on both journal tables.
-- PostgreSQL 16 requires a table-level privilege. The immutable ledger triggers
-- reject every row update, and only the migration role can change those triggers.
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_trigger
      WHERE (tgrelid, tgname) IN (
        ('ledger_transactions'::regclass, 'ledger_transactions_no_update_delete'),
        ('ledger_entries'::regclass, 'ledger_entries_no_update_delete')
      ) AND tgenabled IN ('O', 'A')) <> 2 THEN
    RAISE EXCEPTION 'The ledger immutability triggers must be enabled before granting reconciliation access';
  END IF;
END $$;

GRANT UPDATE ON ledger_transactions, ledger_entries TO atlas_worker;

-- Webhook fan-out takes the same merchant lock as endpoint management.
GRANT SELECT, UPDATE (updated_at) ON merchants TO atlas_webhooks;
GRANT SELECT, UPDATE (published_at) ON events TO atlas_webhooks;
GRANT SELECT ON webhook_endpoints TO atlas_webhooks;
GRANT SELECT, INSERT, UPDATE (status, attempt, next_retry_at, response_code, response_ms,
  last_error, claim_token) ON webhook_deliveries TO atlas_webhooks;
GRANT USAGE ON SEQUENCE webhook_deliveries_id_seq TO atlas_webhooks;

COMMIT;
