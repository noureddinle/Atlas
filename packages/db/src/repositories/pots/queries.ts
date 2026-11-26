import type { Kysely, Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { potColumns } from "./columns.js";
import type {
  ListPotsInput,
  Pot,
  PotPage,
  PotScope,
  PotTarget,
} from "./types.js";
import {
  normalizePotListInput,
  normalizePotTarget,
} from "./validation.js";

function scopedPots(db: Kysely<Database>, scope: PotScope) {
  return db
    .selectFrom("pots")
    .where("pots.merchant_id", "=", scope.merchant_id);
}

function potByIdQuery(db: Kysely<Database>, input: PotTarget) {
  const target = normalizePotTarget(input);

  return scopedPots(db, target)
    .select(potColumns)
    .where("pots.id", "=", target.pot_id);
}

export function findPotById(
  db: Kysely<Database>,
  input: PotTarget,
): Promise<Pot | undefined> {
  return potByIdQuery(db, input).executeTakeFirst();
}

export function lockPotById(
  trx: Transaction<Database>,
  input: PotTarget,
): Promise<Pot | undefined> {
  return potByIdQuery(trx, input)
    .forNoKeyUpdate()
    .executeTakeFirst();
}

export async function listPots(
  db: Kysely<Database>,
  input: ListPotsInput,
): Promise<PotPage> {
  const scope = normalizePotListInput(input);
  let base = scopedPots(db, scope);

  if (scope.wallet_id !== undefined) {
    base = base.where("pots.wallet_id", "=", scope.wallet_id);
  }

  let query = base
    .select(potColumns)
    .orderBy("pots.id", "desc")
    .limit(scope.limit + 1);

  if (scope.status !== undefined) {
    query = query.where("pots.status", "=", scope.status);
  }

  if (scope.after_pot_id !== undefined) {
    const cursor = base
      .select("pots.id")
      .where("pots.id", "=", scope.after_pot_id);

    query = query.where("pots.id", "<", cursor);
  }

  const rows = await query.execute();
  const items = rows.slice(0, scope.limit);

  return {
    items,
    next_cursor: rows.length > scope.limit ? (items.at(-1)?.id ?? null) : null,
  };
}