import type { DatabaseClient } from "../../client/types.js";
import { billingUuid } from "../shared/billing.js";
import { assertValidDate, batchLimit } from "../shared/validation.js";
import type { BusinessAccountTarget } from "./types.js";

export interface ListRecoverableBusinessAccountOpeningsInput {
  stale_before: Date;
  after_business_account_id?: string;
  limit?: number;
}

export async function listRecoverableBusinessAccountOpenings(
  db: DatabaseClient,
  input: ListRecoverableBusinessAccountOpeningsInput,
): Promise<BusinessAccountTarget[]> {
  assertValidDate(input.stale_before, "Business account recovery cutoff");

  const cutoff = new Date(input.stale_before.getTime());
  const limit = batchLimit(input.limit, "Business account recovery", 100);

  let query = db
    .selectFrom("business_accounts")
    .select(["id as business_account_id", "merchant_id"])
    .where("status", "=", "opening")
    .where("updated_at", "<", cutoff);

  if (input.after_business_account_id !== undefined) {
    query = query.where("id", ">", billingUuid(input.after_business_account_id));
  }

  return query.orderBy("id", "asc").limit(limit).execute();
}
