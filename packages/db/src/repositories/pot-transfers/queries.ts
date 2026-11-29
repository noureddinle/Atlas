import type { Kysely, Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { potTransferColumns } from "./columns.js";
import type {
  ListPotTransfersInput,
  PotTransfer,
  PotTransferPage,
  PotTransferScope,
  PotTransferTarget,
} from "./types.js";
import { normalizePotTransferListInput, normalizePotTransferTarget } from "./validation.js";

function scopedPotTransfers(db: Kysely<Database>, scope: PotTransferScope) {
  return db.selectFrom("pot_transfers").where("pot_transfers.merchant_id", "=", scope.merchant_id);
}

function potTransferByIdQuery(db: Kysely<Database>, input: PotTransferTarget) {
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
  return potTransferByIdQuery(trx, input).forNoKeyUpdate().executeTakeFirst();
}

export async function listPotTransfers(
  db: Kysely<Database>,
  input: ListPotTransfersInput,
): Promise<PotTransferPage> {
  const scope = normalizePotTransferListInput(input);
  let base = scopedPotTransfers(db, scope);

  if (scope.account_id !== undefined) {
    const accountId = scope.account_id;

    // Main account ids are wallet ids; Main is the endpoint whose pot is NULL.
    base = base.where((eb) =>
      eb.or([
        eb("pot_transfers.source_pot_id", "=", accountId),
        eb("pot_transfers.destination_pot_id", "=", accountId),
        eb.and([
          eb("pot_transfers.wallet_id", "=", accountId),
          eb.or([
            eb("pot_transfers.source_pot_id", "is", null),
            eb("pot_transfers.destination_pot_id", "is", null),
          ]),
        ]),
      ]),
    );
  }

  let query = base
    .select(potTransferColumns)
    .orderBy("pot_transfers.id", "desc")
    .limit(scope.limit + 1);

  if (scope.status !== undefined) {
    query = query.where("pot_transfers.status", "=", scope.status);
  }

  if (scope.after_pot_transfer_id !== undefined) {
    const cursor = scopedPotTransfers(db, scope)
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
