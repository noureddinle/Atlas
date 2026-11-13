import { sql } from "kysely";
import type { DatabaseClient } from "../../client/types.js";
import type { AssistantJobTarget } from "./types.js";

export function findUserAssistantJob(
  db: DatabaseClient,
  input: AssistantJobTarget & { user_id: string },
) {
  return db
    .selectFrom("assistant_jobs")
    .selectAll()
    .where("id", "=", input.assistant_job_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .where("user_id", "=", input.user_id)
    .executeTakeFirst();
}

export function listRecoverableAssistantJobs(db: DatabaseClient) {
  return db
    .selectFrom("assistant_jobs")
    .select(["id", "merchant_id", "mode"])
    .where("attempts", "<", 3)
    .where((eb) =>
      eb.or([
        eb.and([
          eb("status", "=", "queued"),
          eb("updated_at", "<=", sql<Date>`statement_timestamp() - interval '1 minute'`),
        ]),
        eb.and([
          eb("status", "=", "running"),
          eb("lease_expires_at", "<=", sql<Date>`statement_timestamp()`),
        ]),
      ]),
    )
    .orderBy("created_at")
    .orderBy("id")
    .limit(100)
    .execute();
}
