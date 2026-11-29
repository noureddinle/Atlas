import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { billingScope, billingUuid } from "../shared/billing.js";
import type { AccountRoute, AccountTarget } from "./types.js";

/**
 * Resolves a public account id: a pot id names a pot account, a wallet id
 * names the Main account of that wallet. Both are scoped to the merchant.
 */
export async function findAccountRoute(
  db: Kysely<Database>,
  input: AccountTarget,
): Promise<AccountRoute | undefined> {
  const scope = billingScope(input);
  const accountId = billingUuid(input.account_id);

  const pot = await db
    .selectFrom("pots")
    .select(["id", "wallet_id"])
    .where("merchant_id", "=", scope.merchant_id)
    .where("id", "=", accountId)
    .executeTakeFirst();

  if (pot) return { wallet_id: pot.wallet_id, pot_id: pot.id };

  const wallet = await db
    .selectFrom("wallets")
    .select("id")
    .where("merchant_id", "=", scope.merchant_id)
    .where("id", "=", accountId)
    .executeTakeFirst();

  return wallet ? { wallet_id: wallet.id, pot_id: null } : undefined;
}
