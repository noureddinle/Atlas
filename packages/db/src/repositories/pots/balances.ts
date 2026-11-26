import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { qualifiedPotColumns } from "./columns.js";
import { PotError } from "./errors.js";
import type { PotBalance, PotTarget } from "./types.js";
import { normalizePotTarget } from "./validation.js";

export async function findPotBalance(
  db: Kysely<Database>,
  input: PotTarget,
): Promise<PotBalance | undefined> {
  const target = normalizePotTarget(input);

  const row = await db
    .selectFrom("pots")
    .leftJoin(
      "ledger_accounts as accounts",
      "accounts.id",
      "pots.ledger_account_id",
    )
    .leftJoin(
      "account_balances as balances",
      "balances.account_id",
      "accounts.id",
    )
    .select(qualifiedPotColumns)
    .select("balances.balance_minor as available_minor")
    .select(
      sql<boolean | null>`
        accounts.type::text = 'merchant_pot'
        AND accounts.code = ('pot:' || pots.id::text)
        AND accounts.wallet_id = pots.wallet_id
        AND accounts.currency = pots.currency
        AND accounts.normal_balance = 'credit'
        AND NOT accounts.allow_negative
        AND accounts.payment_provider_id IS NULL
      `.as("account_valid"),
    )
    .select((eb) =>
      eb
        .selectFrom("pot_transfers")
        .select(
          sql<string>`
            coalesce(sum(pot_transfers.amount_minor), 0)::text
          `.as("amount"),
        )
        .whereRef("pot_transfers.pot_id", "=", "pots.id")
        .whereRef("pot_transfers.merchant_id", "=", "pots.merchant_id")
        .whereRef("pot_transfers.wallet_id", "=", "pots.wallet_id")
        .whereRef("pot_transfers.currency", "=", "pots.currency")
        .whereRef(
          "pot_transfers.payment_provider_id",
          "=",
          "pots.payment_provider_id",
        )
        .where("pot_transfers.direction", "=", "out")
        .where("pot_transfers.status", "in", ["pending", "processing"])
        .as("reserved_minor_text"),
    )
    .where("pots.id", "=", target.pot_id)
    .where("pots.merchant_id", "=", target.merchant_id)
    .executeTakeFirst();

  if (row === undefined) return undefined;

  const {
    account_valid,
    available_minor,
    reserved_minor_text,
    ...pot
  } = row;

  if (
    account_valid !== true ||
    available_minor === null ||
    available_minor < 0n ||
    reserved_minor_text === null
  ) {
    throw new PotError("account_configuration");
  }

  const reserved_minor = BigInt(reserved_minor_text);

  if (reserved_minor < 0n) {
    throw new PotError("account_configuration");
  }

  return { ...pot, available_minor, reserved_minor };
}