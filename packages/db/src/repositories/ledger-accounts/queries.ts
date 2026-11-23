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
    .where("wallets.currency", "=", scope.currency)
    .where("ledger_accounts.currency", "=", scope.currency)
    .orderBy("ledger_accounts.type", "asc")
    .execute();
}

export function findPlatformLedgerAccount(
  db: Kysely<Database>,
  scope: PlatformLedgerAccountScope,
): Promise<LedgerAccount | undefined> {
  // Historical codes are opaque; the unique scope is account type and currency.
  return db
    .selectFrom("ledger_accounts")
    .select(ledgerAccountColumns)
    .where("wallet_id", "is", null)
    .where("payment_provider_id", "is", null)
    .where("type", "=", scope.account_type)
    .where("currency", "=", scope.currency)
    .executeTakeFirst();
}
