import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { qualifiedWalletColumns } from "./columns.js";
import type { WalletBalance, WalletTarget } from "./types.js";

export function findWalletBalance(
  db: Kysely<Database>,
  input: WalletTarget,
): Promise<WalletBalance | undefined> {
  return db
    .selectFrom("wallets")
    .innerJoin("wallet_balances as balances", "balances.wallet_id", "wallets.id")
    .select(qualifiedWalletColumns)
    .select([
      sql<bigint>`coalesce(balances.available_minor, 0::bigint)`.as("available_minor"),
      sql<bigint>`coalesce(balances.pending_minor, 0::bigint)`.as("pending_minor"),
      sql<bigint>`coalesce(balances.reserved_minor, 0::bigint)`.as("reserved_minor"),
    ])
    .where("wallets.id", "=", input.wallet_id)
    .where("wallets.merchant_id", "=", input.merchant_id)
    .where("wallets.mode", "=", input.mode)
    .where("wallets.currency", "=", input.currency)
    .executeTakeFirst();
}
