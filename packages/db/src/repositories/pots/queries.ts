import type { Kysely, Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { potColumns } from "./columns.js";
import type { Pot, PotScope, PotTarget } from "./types.js";
import { normalizePotTarget } from "./validation.js";

function scopedPots(db: Kysely<Database>, scope: PotScope) {
  return db.selectFrom("pots").where("pots.merchant_id", "=", scope.merchant_id);
}

function potByIdQuery(db: Kysely<Database>, input: PotTarget) {
  const target = normalizePotTarget(input);

  return scopedPots(db, target).select(potColumns).where("pots.id", "=", target.pot_id);
}

export function findPotById(db: Kysely<Database>, input: PotTarget): Promise<Pot | undefined> {
  return potByIdQuery(db, input).executeTakeFirst();
}

export function lockPotById(
  trx: Transaction<Database>,
  input: PotTarget,
): Promise<Pot | undefined> {
  return potByIdQuery(trx, input).forNoKeyUpdate().executeTakeFirst();
}
