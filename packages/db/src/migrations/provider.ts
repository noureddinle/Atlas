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
    };
  },
};
