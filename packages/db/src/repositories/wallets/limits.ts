import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import type { Wallet, WalletTierLimits } from "./types.js";

export function findWalletTierLimits(
  db: Kysely<Database>,
  tier: Wallet["tier"],
): Promise<WalletTierLimits | undefined> {
  return db
    .selectFrom("wallet_tier_limits")
    .select([
      "tier",
      "max_balance_minor",
      "max_monthly_in_minor",
      "max_single_txn_minor",
      "requires_verified_rib",
      "description",
    ])
    .where("tier", "=", tier)
    .executeTakeFirst();
}
