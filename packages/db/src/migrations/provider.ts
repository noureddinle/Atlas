import type { MigrationProvider } from "kysely/migration";
import * as initial from "./0001_initial.js";
import * as walletsAndLedger from "./0002_wallets_and_ledger.js";
import * as ledgerIntegrity from "./0003_ledger_integrity.js";
import * as authentication from "./0004_authentication.js";
import * as partnerVerification from "./0005_partner_verification.js";
import * as apiKeySecurity from "./0006_api_key_security.js";
import * as bankAccountVerification from "./0007_bank_account_verification.js";
import * as ledgerPostingGuards from "./0008_ledger_posting_guards.js";

import * as payoutReservations from "./0009_payout_reservations.js";
import * as partnerSafeguarding from "./0010_partner_safeguarding.js";
import * as payoutCompletion from "./0011_payout_completion.js";
import * as paymentRequests from "./0012_payment_requests.js";
import * as paymentOutcomes from "./0013_payment_outcomes.js";
import * as confirmedSettlements from "./0014_confirmed_settlements.js";
import * as partnerReconciliation from "./0015_partner_reconciliation.js";
import * as refundReservations from "./0016_refund_reservations.js";
import * as integrationGuards from "./0017_integration_guards.js";
import * as rejectedCallbackPrivacy from "./0018_rejected_callback_privacy.js";
import * as publicCheckoutEventNames from "./0019_public_checkout_event_names.js";
import * as idempotencyScopes from "./0020_idempotency_scopes.js";

export const migrationProvider: MigrationProvider = {
  async getMigrations() {
    return {
      "0001_initial": initial,
      "0002_wallets_and_ledger": walletsAndLedger,
      "0003_ledger_integrity": ledgerIntegrity,
      "0004_authentication": authentication,
      "0005_partner_verification": partnerVerification,
      "0006_api_key_security": apiKeySecurity,
      "0007_bank_account_verification": bankAccountVerification,
      "0008_ledger_posting_guards": ledgerPostingGuards,
      "0009_payout_reservations": payoutReservations,
      "0010_partner_safeguarding": partnerSafeguarding,
      "0011_payout_completion": payoutCompletion,
      "0012_payment_requests": paymentRequests,
      "0013_payment_outcomes": paymentOutcomes,
      "0014_confirmed_settlements": confirmedSettlements,
      "0015_partner_reconciliation": partnerReconciliation,
      "0016_refund_reservations": refundReservations,
      "0017_integration_guards": integrationGuards,
      "0018_rejected_callback_privacy": rejectedCallbackPrivacy,
      "0019_public_checkout_event_names": publicCheckoutEventNames,
      "0020_idempotency_scopes": idempotencyScopes,
    };
  },
};
