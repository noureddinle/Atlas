import type { Kysely, Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import type { PotTarget } from "../pots/types.js";
import { potTransferColumns } from "./columns.js";
import type {
  ListPotTransfersInput,
  PotTransfer,
  PotTransferPage,
  PotTransferTarget,
} from "./types.js";
import {
  normalizePotTransferListInput,
  normalizePotTransferScope,
  normalizePotTransferTarget,
} from "./validation.js";

function scopedPotTransfers(db: Kysely<Database>, input: PotTarget) {
  const scope = normalizePotTransferScope(input);

  return db
    .selectFrom("pot_transfers")
    .where("pot_transfers.merchant_id", "=", scope.merchant_id)
    .where("pot_transfers.pot_id", "=", scope.pot_id);
}

function potTransferByIdQuery(
  db: Kysely<Database>,
  input: PotTransferTarget,
) {
  const target = normalizePotTransferTarget(input);

  return scopedPotTransfers(db, target)
    .select(potTransferColumns)
    .where("pot_transfers.id", "=", target.pot_transfer_id);
}

export function findPotTransferById(
  db: Kysely<Database>,
  input: PotTransferTarget,
): Promise<PotTransfer | undefined> {
  return potTransferByIdQuery(db, input).executeTakeFirst();
}

export function lockPotTransferById(
  trx: Transaction<Database>,
  input: PotTransferTarget,
): Promise<PotTransfer | undefined> {
  // Call after acquiring the merchant, wallet, and pot locks.
  return potTransferByIdQuery(trx, input)
    .forNoKeyUpdate()
    .executeTakeFirst();
}

export async function listPotTransfers(
  db: Kysely<Database>,
  input: ListPotTransfersInput,
): Promise<PotTransferPage> {
  const scope = normalizePotTransferListInput(input);
  const base = scopedPotTransfers(db, scope);

  let query = base
    .select(potTransferColumns)
    .orderBy("pot_transfers.id", "desc")
    .limit(scope.limit + 1);

  if (scope.status !== undefined) {
    query = query.where("pot_transfers.status", "=", scope.status);
  }

  if (scope.direction !== undefined) {
    query = query.where("pot_transfers.direction", "=", scope.direction);
  }

  if (scope.after_pot_transfer_id !== undefined) {
    const cursor = base
      .select("pot_transfers.id")
      .where("pot_transfers.id", "=", scope.after_pot_transfer_id);

    query = query.where("pot_transfers.id", "<", cursor);
  }

  const rows = await query.execute();
  const items = rows.slice(0, scope.limit);

  return {
    items,
    next_cursor: rows.length > scope.limit ? (items.at(-1)?.id ?? null) : null,
  };
}