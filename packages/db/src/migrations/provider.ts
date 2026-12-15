import type { MigrationProvider } from "kysely/migration";
import * as initial from "./0001_initial.js";
import * as walletsAndLedger from "./0002_wallets_and_ledger.js";
import * as ledgerIntegrity from "./0003_ledger_integrity.js";
import * as authentication from "./0004_authentication.js";
import * as identityVerification from "./0005_partner_verification.js";
import * as apiKeySecurity from "./0006_api_key_security.js";
import * as bankAccountVerification from "./0007_bank_account_verification.js";
import * as ledgerPostingGuards from "./0008_ledger_posting_guards.js";
import * as payoutReservations from "./0009_payout_reservations.js";
import * as providerSafeguarding from "./0010_partner_safeguarding.js";
import * as payoutCompletion from "./0011_payout_completion.js";
import * as paymentRequests from "./0012_payment_requests.js";
import * as paymentOutcomes from "./0013_payment_outcomes.js";
import * as confirmedSettlements from "./0014_confirmed_settlements.js";
import * as providerReconciliation from "./0015_partner_reconciliation.js";
import * as refundReservations from "./0016_refund_reservations.js";
import * as integrationGuards from "./0017_integration_guards.js";
import * as rejectedCallbackPrivacy from "./0018_rejected_callback_privacy.js";
import * as publicCheckoutEventNames from "./0019_public_checkout_event_names.js";
import * as idempotencyScopes from "./0020_idempotency_scopes.js";
import * as bankVerificationDispatch from "./0021_bank_verification_dispatch.js";
import * as paymentProviderNaming from "./0022_payment_provider_naming.js";
import * as checkoutWalletBinding from "./0023_checkout_wallet_binding.js";
import * as checkoutPaymentRedirect from "./0024_checkout_payment_redirect.js";
import * as callbackSnapshots from "./0025_callback_snapshots.js";
import * as customers from "./0026_customers.js";
import * as checkoutOrigins from "./0027_merchant_checkout_origins.js";
import * as refundLifecycle from "./0028_refund_lifecycle.js";
import * as productsAndPrices from "./0029_products_and_prices.js";
import * as plans from "./0030_product_plans.js";
import * as invoices from "./0031_invoices.js";
import * as subscriptions from "./0032_subscriptions.js";
import * as namingCleanup from "./0033_naming_cleanup.js";
import * as invoiceNumberCounter from "./0034_invoice_number_counter.js";
import * as assistantJobs from "./0035_assistant_jobs.js";
import * as taxRates from "./0036_tax_rates.js";
import * as accountsNaming from "./0037_accounts_naming.js";
import * as billingTaxes from "./0038_billing_taxes.js";
import * as invoiceCollection from "./0039_invoice_collection.js";
import * as providerAccountsNaming from "./0040_provider_accounts_naming.js";
import * as resourceChangeNotifications from "./0041_resource_change_notifications.js";
import * as payoutResourceNotifications from "./0042_payout_resource_notifications.js";
import * as refundResourceNotifications from "./0043_refund_resource_notifications.js";
import * as verificationCases from "./0044_verification_cases.js";
import * as kybDecisions from "./0045_kyb_decisions.js";
import * as verificationProviderEnvironment from "./0046_verification_provider_environment.js";
import * as hostedVerificationWorkflow from "./0047_hosted_verification_workflow.js";
import * as verificationResourceNotifications from "./0048_verification_resource_notifications.js";
import * as invoiceResourceNotifications from "./0049_invoice_resource_notifications.js";
import * as subscriptionResourceNotifications from "./0050_subscription_resource_notifications.js";
import * as chatRunsNaming from "./0051_chat_runs_naming.js";
import * as sdkApiKeyPermissions from "./0052_sdk_api_key_permissions.js";
import * as transactionFeedNotifications from "./0053_transaction_feed_notifications.js";
import * as removeEnvMode from "./0054_remove_env_mode.js";
import * as storageFiles from "./0055_storage_files.js";
import * as earmarks from "./0056_earmarks.js";
import * as pots from "./0057_pots.js";
import * as potTransferIdempotency from "./0058_pot_transfer_idempotency.js";
import * as earmarkPotConversion from "./0059_earmark_pot_conversion.js";
import * as recipients from "./0060_recipients.js";
import * as businessAccounts from "./0061_business_accounts.js";
import * as accountOperations from "./0062_account_operations.js";
import * as accountReconciliations from "./0063_account_reconciliations.js";
import * as accountLifecycleFixes from "./0064_account_lifecycle_fixes.js";
import * as ledgerReferenceIndexes from "./0065_ledger_reference_indexes.js";
import * as recipientNaming from "./0066_recipient_naming.js";
import * as businessAccountLimits from "./0067_business_account_limits.js";
import * as walletLimitsReadOnly from "./0068_wallet_limits_read_only.js";
import * as payoutReturns from "./0069_payout_returns.js";
import * as eventBusRelay from "./0070_event_bus_relay.js";
import * as accountNaming from "./0071_account_naming.js";
import * as chatRunQueue from "./0072_chat_run_queue.js";
import * as moneyRules from "./0073_money_rules.js";
import * as moneyRuleRuns from "./0074_money_rule_runs.js";
import * as moneyRuleActivation from "./0075_money_rule_activation.js";
import * as eventSourceTime from "./0076_event_source_time.js";
import * as documentIndex from "./0077_document_index.js";
import * as documentEmbeddings from "./0078_document_embeddings.js";
import * as oauthClients from "./0079_oauth_clients.js";
import * as oauthGrants from "./0080_oauth_grants.js";
import * as oauthAuthorizationCodes from "./0081_oauth_authorization_codes.js";
import * as oauthTokens from "./0082_oauth_tokens.js";

export const migrationProvider: MigrationProvider = {
  async getMigrations() {
    return {
      "0001_initial": initial,
      "0002_wallets_and_ledger": walletsAndLedger,
      "0003_ledger_integrity": ledgerIntegrity,
      "0004_authentication": authentication,
      "0005_partner_verification": identityVerification,
      "0006_api_key_security": apiKeySecurity,
      "0007_bank_account_verification": bankAccountVerification,
      "0008_ledger_posting_guards": ledgerPostingGuards,
      "0009_payout_reservations": payoutReservations,
      "0010_partner_safeguarding": providerSafeguarding,
      "0011_payout_completion": payoutCompletion,
      "0012_payment_requests": paymentRequests,
      "0013_payment_outcomes": paymentOutcomes,
      "0014_confirmed_settlements": confirmedSettlements,
      "0015_partner_reconciliation": providerReconciliation,
      "0016_refund_reservations": refundReservations,
      "0017_integration_guards": integrationGuards,
      "0018_rejected_callback_privacy": rejectedCallbackPrivacy,
      "0019_public_checkout_event_names": publicCheckoutEventNames,
      "0020_idempotency_scopes": idempotencyScopes,
      "0021_bank_verification_dispatch": bankVerificationDispatch,
      "0022_payment_provider_naming": paymentProviderNaming,
      "0023_checkout_wallet_binding": checkoutWalletBinding,
      "0024_checkout_payment_redirect": checkoutPaymentRedirect,
      "0025_callback_snapshots": callbackSnapshots,
      "0026_customers": customers,
      "0027_merchant_checkout_origins": checkoutOrigins,
      "0028_refund_lifecycle": refundLifecycle,
      "0029_products_and_prices": productsAndPrices,
      "0030_product_plans": plans,
      "0031_invoices": invoices,
      "0032_subscriptions": subscriptions,
      "0033_naming_cleanup": namingCleanup,
      "0034_invoice_number_counter": invoiceNumberCounter,
      "0035_assistant_jobs": assistantJobs,
      "0036_tax_rates": taxRates,
      "0037_accounts_naming": accountsNaming,
      "0038_billing_taxes": billingTaxes,
      "0039_invoice_collection": invoiceCollection,
      "0040_provider_accounts_naming": providerAccountsNaming,
      "0041_resource_change_notifications": resourceChangeNotifications,
      "0042_payout_resource_notifications": payoutResourceNotifications,
      "0043_refund_resource_notifications": refundResourceNotifications,
      "0044_verification_cases": verificationCases,
      "0045_kyb_decisions": kybDecisions,
      "0046_verification_provider_environment": verificationProviderEnvironment,
      "0047_hosted_verification_workflow": hostedVerificationWorkflow,
      "0048_verification_resource_notifications": verificationResourceNotifications,
      "0049_invoice_resource_notifications": invoiceResourceNotifications,
      "0050_subscription_resource_notifications": subscriptionResourceNotifications,
      "0051_chat_runs_naming": chatRunsNaming,
      "0052_sdk_api_key_permissions": sdkApiKeyPermissions,
      "0053_transaction_feed_notifications": transactionFeedNotifications,
      "0054_remove_env_mode": removeEnvMode,
      "0055_storage_files": storageFiles,
      "0056_earmarks": earmarks,
      "0057_pots": pots,
      "0058_pot_transfer_idempotency": potTransferIdempotency,
      "0059_earmark_pot_conversion": earmarkPotConversion,
      "0060_recipients": recipients,
      "0061_business_accounts": businessAccounts,
      "0062_account_operations": accountOperations,
      "0063_account_reconciliations": accountReconciliations,
      "0064_account_lifecycle_fixes": accountLifecycleFixes,
      "0065_ledger_reference_indexes": ledgerReferenceIndexes,
      "0066_recipient_naming": recipientNaming,
      "0067_business_account_limits": businessAccountLimits,
      "0068_wallet_limits_read_only": walletLimitsReadOnly,
      "0069_payout_returns": payoutReturns,
      "0070_event_bus_relay": eventBusRelay,
      "0071_account_naming": accountNaming,
      "0072_chat_run_queue": chatRunQueue,
      "0073_money_rules": moneyRules,
      "0074_money_rule_runs": moneyRuleRuns,
      "0075_money_rule_activation": moneyRuleActivation,
      "0076_event_source_time": eventSourceTime,
      "0077_document_index": documentIndex,
      "0078_document_embeddings": documentEmbeddings,
      "0079_oauth_clients": oauthClients,
      "0080_oauth_grants": oauthGrants,
      "0081_oauth_authorization_codes": oauthAuthorizationCodes,
      "0082_oauth_tokens": oauthTokens,
    };
  },
};
