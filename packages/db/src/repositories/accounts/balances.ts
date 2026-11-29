import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { findPotBalance } from "../pots/balances.js";
import { findWalletBalance } from "../wallets/balances.js";
import { findAccount } from "./queries.js";
import type { AccountBalance, AccountTarget } from "./types.js";

/** Holds attributed to the Main account: unfinished transfers and payouts it funds. */
async function mainReservedMinor(
  db: Kysely<Database>,
  merchantId: string,
  walletId: string,
): Promise<bigint> {
  const row = await db
    .selectNoFrom(
      sql<string>`(
        coalesce((
          SELECT sum(transfer.amount_minor)
          FROM public.pot_transfers AS transfer
          WHERE transfer.merchant_id = ${merchantId}::uuid
            AND transfer.wallet_id = ${walletId}::uuid
            AND transfer.source_pot_id IS NULL
            AND transfer.status IN ('pending', 'processing')
        ), 0)
        + coalesce((
          SELECT sum(payout.amount_minor::numeric + payout.fee_minor::numeric)
          FROM public.payouts AS payout
          WHERE payout.merchant_id = ${merchantId}::uuid
            AND payout.wallet_id = ${walletId}::uuid
            AND payout.source_pot_id IS NULL
            AND payout.reservation_transaction_id IS NOT NULL
            AND payout.status IN ('requested', 'processing')
        ), 0)
      )::text`.as("reserved"),
    )
    .executeTakeFirstOrThrow();

  return BigInt(row.reserved);
}

export async function findAccountBalance(
  db: Kysely<Database>,
  input: AccountTarget,
): Promise<AccountBalance | undefined> {
  const account = await findAccount(db, input);
  if (!account) return undefined;

  if (account.kind === "pot") {
    const balance = await findPotBalance(db, {
      merchant_id: account.merchant_id,
      pot_id: account.id,
    });
    if (!balance) return undefined;

    return {
      account,
      available_minor: balance.available_minor,
      pending_minor: 0n,
      reserved_minor: balance.reserved_minor,
    };
  }

  const wallet = await findWalletBalance(db, {
    merchant_id: account.merchant_id,
    wallet_id: account.wallet_id,
    currency: account.currency,
  });
  if (!wallet) return undefined;

  return {
    account,
    available_minor: wallet.available_minor,
    pending_minor: wallet.pending_minor,
    reserved_minor: await mainReservedMinor(db, account.merchant_id, account.wallet_id),
  };
}
