import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { ledgerAccountColumns, qualifiedLedgerAccountColumns } from "./columns.js";
import type {
  LedgerAccount,
  PlatformLedgerAccountScope,
  WalletLedgerAccountScope,
} from "./types.js";

export function listWalletLedgerAccounts(
  db: Kysely<Database>,
  scope: WalletLedgerAccountScope,
): Promise<LedgerAccount[]> {
  return db
    .selectFrom("ledger_accounts")
    .innerJoin("wallets", "wallets.id", "ledger_accounts.wallet_id")
    .select(qualifiedLedgerAccountColumns)
    .where("wallets.merchant_id", "=", scope.merchant_id)
    .where("wallets.id", "=", scope.wallet_id)
    .where("wallets.mode", "=", scope.mode)
    .where("wallets.currency", "=", scope.currency)
    .where("ledger_accounts.mode", "=", scope.mode)
    .where("ledger_accounts.currency", "=", scope.currency)
    .orderBy("ledger_accounts.type", "asc")
    .execute();
}

// Internal platform lookup, not a merchant/assistant browsing endpoint.
export function findPlatformLedgerAccount(
  db: Kysely<Database>,
  scope: PlatformLedgerAccountScope,
): Promise<LedgerAccount | undefined> {
  return db
    .selectFrom("ledger_accounts")
    .select(ledgerAccountColumns)
    .where("wallet_id", "is", null)
    .where("type", "=", scope.account_type)
    .where("mode", "=", scope.mode)
    .where("currency", "=", scope.currency)
    .where("code", "=", `platform:${scope.account_type}:${scope.mode}`)
    .executeTakeFirst();
}
