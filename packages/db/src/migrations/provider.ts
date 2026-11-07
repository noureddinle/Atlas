import type { MigrationProvider } from "kysely/migration";
import * as initial from "./0001_initial.js";
import * as walletsAndLedger from "./0002_wallets_and_ledger.js";
import * as ledgerIntegrity from "./0003_ledger_integrity.js";

export const migrationProvider: MigrationProvider = {
  async getMigrations() {
    return {
      "0001_initial": initial,
      "0002_wallets_and_ledger": walletsAndLedger,
      "0003_ledger_integrity": ledgerIntegrity,
    };
  },
};