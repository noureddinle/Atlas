import type { DatabaseClient } from "../../client/types.js";
import { billingUuid } from "../shared/billing.js";
import { assertValidDate, batchLimit } from "../shared/validation.js";
import type { AccountApplicationTarget } from "./types.js";

export interface ListRecoverableAccountApplicationsInput {
  stale_before: Date;
  after_application_id?: string;
  limit?: number;
}

/** Submitted or under-review applications whose partner outcome is still pending. */
export async function listRecoverableAccountApplications(
  db: DatabaseClient,
  input: ListRecoverableAccountApplicationsInput,
): Promise<AccountApplicationTarget[]> {
  assertValidDate(input.stale_before, "Application recovery cutoff");

  const cutoff = new Date(input.stale_before.getTime());
  const limit = batchLimit(input.limit, "Application recovery", 100);

  let query = db
    .selectFrom("account_applications")
    .select(["id as application_id", "merchant_id"])
    .where("status", "in", ["submitted", "under_review"])
    .where("updated_at", "<", cutoff);

  if (input.after_application_id !== undefined) {
    query = query.where("id", ">", billingUuid(input.after_application_id));
  }

  return query.orderBy("id", "asc").limit(limit).execute();
}
