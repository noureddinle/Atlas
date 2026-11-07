import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { ledgerAccountColumns } from "./columns.js";
import { LedgerAccountConfigurationError } from "./errors.js";
import type { LedgerAccount, WalletAccountType, WalletLedgerAccounts } from "./types.js";

const definitions = [
  { key: "available", type: "merchant_available" },
  { key: "pending", type: "merchant_pending" },
  { key: "reserved", type: "merchant_reserved" },
] as const satisfies readonly { key: keyof WalletLedgerAccounts; type: WalletAccountType }[];

// Internal provisioning helper. The caller holds the merchant/wallet locks
// and supplies the wallet row read from PostgreSQL, never a request-body object.
export async function ensureWalletLedgerAccounts(
  trx: Transaction<Database>,
  wallet: { id: string; mode: LedgerAccount["mode"]; currency: string },
): Promise<WalletLedgerAccounts> {
  await trx
    .insertInto("ledger_accounts")
    .values(
      definitions.map((definition) => ({
        code: `wallet:${wallet.id}:${definition.key}`,
        type: definition.type,
        normal_balance: "credit" as const,
        wallet_id: wallet.id,
        mode: wallet.mode,
        currency: wallet.currency,
        allow_negative: false,
      })),
    )
    .onConflict((conflict) => conflict.columns(["wallet_id", "type"]).doNothing())
    .execute();

  const rows = await trx
    .selectFrom("ledger_accounts")
    .select(ledgerAccountColumns)
    .where("wallet_id", "=", wallet.id)
    .execute();
  if (rows.length !== definitions.length)
    throw new LedgerAccountConfigurationError("inconsistent_accounts");

  const result = {} as WalletLedgerAccounts;
  for (const definition of definitions) {
    const account = rows.find((row) => row.type === definition.type);
    if (
      !account ||
      account.mode !== wallet.mode ||
      account.currency !== wallet.currency ||
      account.normal_balance !== "credit" ||
      account.allow_negative ||
      account.code !== `wallet:${wallet.id}:${definition.key}`
    ) {
      throw new LedgerAccountConfigurationError("inconsistent_accounts");
    }
    result[definition.key] = account;
  }

  const accountIds = rows.map((row) => row.id);
  const missingWithHistory = await trx
    .selectFrom("ledger_accounts")
    .leftJoin("account_balances", "account_balances.account_id", "ledger_accounts.id")
    .select("ledger_accounts.id")
    .where("ledger_accounts.id", "in", accountIds)
    .where("account_balances.account_id", "is", null)
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom("ledger_entries")
          .select("id")
          .whereRef("ledger_entries.account_id", "=", "ledger_accounts.id"),
      ),
    )
    .executeTakeFirst();
  if (missingWithHistory) throw new LedgerAccountConfigurationError("missing_balance_cache");

  // Zero initialization only. Never reset an existing balance on a retry.
  await trx
    .insertInto("account_balances")
    .values(accountIds.map((accountId) => ({ account_id: accountId })))
    .onConflict((conflict) => conflict.column("account_id").doNothing())
    .execute();
  return result;
}
