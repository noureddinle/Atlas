import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { qualifiedWalletColumns } from "./columns.js";
import type { WalletBalance, WalletTarget } from "./types.js";

export async function findWalletBalance(
  db: Kysely<Database>,
  input: WalletTarget,
): Promise<WalletBalance | undefined> {
  const row = await db
    .selectFrom("wallets")
    .innerJoin("wallet_balances as balances", "balances.wallet_id", "wallets.id")
    .select(qualifiedWalletColumns)
    .select([
      sql<bigint>`balances.available_minor`.as("available_minor"),
      sql<bigint>`balances.pending_minor`.as("pending_minor"),
      sql<bigint>`balances.reserved_minor`.as("reserved_minor"),
    ])
    .select((eb) =>
      eb
        .selectFrom("earmarks")
        .select(
          sql<string>`coalesce(sum(earmarks.amount_minor), 0)::text`.as("amount"),
        )
        .whereRef("earmarks.wallet_id", "=", "wallets.id")
        .whereRef("earmarks.merchant_id", "=", "wallets.merchant_id")
        .whereRef("earmarks.currency", "=", "wallets.currency")
        .where("earmarks.archived_at", "is", null)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("pot_transfers as conversion")
                .select("conversion.id")
                .whereRef("conversion.source_earmark_id", "=", "earmarks.id")
                .whereRef("conversion.merchant_id", "=", "earmarks.merchant_id")
                .whereRef("conversion.wallet_id", "=", "earmarks.wallet_id")
                .whereRef("conversion.currency", "=", "earmarks.currency")
                .where("conversion.direction", "=", "in")
                .where("conversion.status", "in", ["pending", "processing"])
                .where("conversion.reservation_transaction_id", "is not", null),
            ),
          ),
        )
        .as("earmarked_minor_text"),
    )
    .select((eb) =>
      eb
        .selectFrom("pots")
        .leftJoin(
          "ledger_accounts as pot_accounts",
          "pot_accounts.id",
          "pots.ledger_account_id",
        )
        .leftJoin(
          "account_balances as pot_balances",
          "pot_balances.account_id",
          "pot_accounts.id",
        )
        .select(
          sql<string | null>`
            CASE WHEN coalesce(bool_and(
              pot_accounts.type::text = 'merchant_pot'
              AND pot_accounts.code = ('pot:' || pots.id::text)
              AND pot_accounts.wallet_id = pots.wallet_id
              AND pot_accounts.currency = pots.currency
              AND pot_accounts.normal_balance = 'credit'
              AND NOT pot_accounts.allow_negative
              AND pot_accounts.payment_provider_id IS NULL
              AND pots.payment_provider_id IS NOT DISTINCT FROM
                wallets.payment_provider_id
              AND pot_balances.balance_minor IS NOT NULL
              AND pot_balances.balance_minor >= 0
              AND (
                pots.status::text = 'active'
                OR pot_balances.balance_minor = 0
              )
            ), true)
            THEN coalesce(sum(pot_balances.balance_minor), 0)::text
            ELSE NULL
            END
          `.as("amount"),
        )
        .whereRef("pots.wallet_id", "=", "wallets.id")
        .whereRef("pots.merchant_id", "=", "wallets.merchant_id")
        .whereRef("pots.currency", "=", "wallets.currency")
        .as("pots_minor_text"),
    )
    .where("wallets.id", "=", input.wallet_id)
    .where("wallets.merchant_id", "=", input.merchant_id)
    .where("wallets.currency", "=", input.currency)
    .executeTakeFirst();

  if (!row) return undefined;

  const { earmarked_minor_text, pots_minor_text, ...wallet } = row;

  if (earmarked_minor_text === null) {
    throw new Error("Wallet earmark total is unavailable");
  }
  if (pots_minor_text === null) {
    throw new Error("Wallet pot ledger balances are missing or inconsistent");
  }

  const earmarked_minor = BigInt(earmarked_minor_text);
  const pots_minor = BigInt(pots_minor_text);
  const remaining = wallet.available_minor - earmarked_minor;

  const balance = {
    ...wallet,
    pots_minor,
    earmarked_minor,
    free_to_pay_out_minor: remaining > 0n ? remaining : 0n,
    earmarks_overallocated: earmarked_minor > wallet.available_minor,
  };

  return balance;
}