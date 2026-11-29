import type { DatabaseClient } from "../../client/types.js";
import { billingUuid } from "../shared/billing.js";
import { assertValidDate, batchLimit } from "../shared/validation.js";
import type { PotTarget } from "./types.js";

export interface ListRecoverablePotOpeningsInput {
  stale_before: Date;
  after_pot_id?: string;
  limit?: number;
}

export async function listRecoverablePotOpenings(
  db: DatabaseClient,
  input: ListRecoverablePotOpeningsInput,
): Promise<PotTarget[]> {
  const staleBefore = input.stale_before;
  assertValidDate(staleBefore, "Pot opening recovery cutoff");

  const cutoff = new Date(staleBefore.getTime());
  const limit = batchLimit(input.limit, "Pot opening recovery", 100);
  const afterId = input.after_pot_id === undefined ? undefined : billingUuid(input.after_pot_id);

  let query = db
    .selectFrom("pots")
    .select(["id as pot_id", "merchant_id"])
    .where("status", "=", "opening")
    .where((eb) =>
      eb.or([
        eb.and([eb("opening_started_at", "is", null), eb("created_at", "<", cutoff)]),
        eb("opening_started_at", "<", cutoff),
      ]),
    );

  if (afterId !== undefined) {
    query = query.where("id", ">", afterId);
  }

  return query.orderBy("id", "asc").limit(limit).execute();
}
export interface ListRecoverablePotClosuresInput {
  stale_before: Date;
  after_pot_id?: string;
  limit?: number;
}

export async function listRecoverablePotClosures(
  db: DatabaseClient,
  input: ListRecoverablePotClosuresInput,
): Promise<PotTarget[]> {
  assertValidDate(input.stale_before, "Pot closure recovery cutoff");

  const cutoff = new Date(input.stale_before.getTime());
  const limit = batchLimit(input.limit, "Pot closure recovery", 100);
  const afterId = input.after_pot_id === undefined ? undefined : billingUuid(input.after_pot_id);

  let query = db
    .selectFrom("pots")
    .select(["id as pot_id", "merchant_id"])
    .where("status", "=", "closing")
    .where((eb) =>
      eb.or([
        eb.and([eb("closing_started_at", "is", null), eb("updated_at", "<", cutoff)]),
        eb("closing_started_at", "<", cutoff),
      ]),
    );

  if (afterId !== undefined) {
    query = query.where("id", ">", afterId);
  }

  return query.orderBy("id", "asc").limit(limit).execute();
}
