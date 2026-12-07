import { sql } from "kysely";
import type { DatabaseClient } from "../../client/types.js";
import type { ChatRunLease, ChatRunTarget } from "./types.js";

export function findUserChatRun(db: DatabaseClient, input: ChatRunTarget & { user_id: string }) {
  return db
    .selectFrom("chat_runs")
    .selectAll()
    .where("id", "=", input.chat_run_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("user_id", "=", input.user_id)
    .executeTakeFirst();
}

export function listRecoverableChatRuns(db: DatabaseClient) {
  return db
    .selectFrom("chat_runs")
    .select(["id", "merchant_id"])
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

function selectChatRunByLease(db: DatabaseClient, input: ChatRunLease) {
  return db
    .selectFrom("chat_runs")
    .where("id", "=", input.chat_run_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("status", "=", "running")
    .where("lease_token", "=", input.lease_token)
    .where("lease_expires_at", ">", sql<Date>`statement_timestamp()`);
}

export function findLeasedChatRun(db: DatabaseClient, input: ChatRunLease) {
  return selectChatRunByLease(db, input).selectAll().executeTakeFirst();
}

export async function hasChatRunLease(db: DatabaseClient, input: ChatRunLease): Promise<boolean> {
  const row = await selectChatRunByLease(db, input).select("id").executeTakeFirst();
  return row !== undefined;
}
