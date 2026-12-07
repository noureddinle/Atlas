import type { DatabaseClient } from "../../client/types.js";
import { billingUuid } from "../shared/billing.js";
import { assertValidDate, batchLimit } from "../shared/validation.js";
import type { MainAccountOpeningTarget } from "./types.js";

export interface ListRecoverableMainAccountOpeningsInput {
  stale_before: Date;
  after_main_account_opening_id?: string;
  limit?: number;
}

export async function listRecoverableMainAccountOpenings(
  db: DatabaseClient,
  input: ListRecoverableMainAccountOpeningsInput,
): Promise<MainAccountOpeningTarget[]> {
  assertValidDate(input.stale_before, "Main account opening recovery cutoff");

  const cutoff = new Date(input.stale_before.getTime());
  const limit = batchLimit(input.limit, "Main account opening recovery", 100);

  let query = db
    .selectFrom("main_account_openings")
    .select(["id as main_account_opening_id", "merchant_id"])
    .where("status", "=", "opening")
    .where("updated_at", "<", cutoff);

  if (input.after_main_account_opening_id !== undefined) {
    query = query.where("id", ">", billingUuid(input.after_main_account_opening_id));
  }

  return query.orderBy("id", "asc").limit(limit).execute();
}
