import { sql } from "kysely";
import type { DatabaseClient } from "../../client/types.js";
import { billingUuid } from "../shared/billing.js";
import { assertValidDate, batchLimit } from "../shared/validation.js";
import type { PotTransferTarget } from "./types.js";

export interface ListRecoverablePotTransfersInput {
  stale_before: Date;
  after_pot_transfer_id?: string;
  limit?: number;
}

/** pot_id is the transfer's pot endpoint, preferring the source pot. */
export type RecoverablePotTransfer = PotTransferTarget & { pot_id: string };

export async function listRecoverablePotTransfers(
  db: DatabaseClient,
  input: ListRecoverablePotTransfersInput,
): Promise<RecoverablePotTransfer[]> {
  const staleBefore = input.stale_before;
  assertValidDate(staleBefore, "Pot transfer recovery cutoff");

  const cutoff = new Date(staleBefore.getTime());
  const limit = batchLimit(input.limit, "Pot transfer recovery", 100);
  const afterId =
    input.after_pot_transfer_id === undefined
      ? undefined
      : billingUuid(input.after_pot_transfer_id);

  let query = db
    .selectFrom("pot_transfers")
    .select([
      "id as pot_transfer_id",
      "merchant_id",
      sql<string>`coalesce(source_pot_id, destination_pot_id)`.as("pot_id"),
    ])
    .where("reservation_transaction_id", "is not", null)
    .where((eb) =>
      eb.or([
        eb.and([eb("status", "=", "pending"), eb("created_at", "<", cutoff)]),
        eb.and([eb("status", "=", "processing"), eb("started_at", "<", cutoff)]),
      ]),
    );

  if (afterId !== undefined) {
    query = query.where("id", ">", afterId);
  }

  return query.orderBy("id", "asc").limit(limit).execute();
}
