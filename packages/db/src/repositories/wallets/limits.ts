import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { billingCurrency, billingUuid } from "../shared/billing.js";
import type { Wallet, WalletTarget, WalletTierLimits } from "./types.js";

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

/** Resolves limits for one merchant-owned wallet through the shared SQL policy. */
export async function findWalletLimits(
  db: Kysely<Database>,
  input: WalletTarget,
): Promise<WalletTierLimits | undefined> {
  const walletId = billingUuid(input.wallet_id);
  const merchantId = billingUuid(input.merchant_id);
  const currency = billingCurrency(input.currency);

  const result = await sql<WalletTierLimits>`
    SELECT
      limits.tier,
      limits.max_balance_minor,
      limits.max_monthly_in_minor,
      limits.max_single_txn_minor,
      limits.requires_verified_rib,
      limits.description
    FROM public.wallets AS wallet
    CROSS JOIN LATERAL public.wallet_effective_limits(wallet.id) AS limits
    WHERE wallet.id = ${walletId}::UUID
      AND wallet.merchant_id = ${merchantId}::UUID
      AND wallet.currency = ${currency}
  `.execute(db);

  return result.rows[0];
}
