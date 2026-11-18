import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import type { DatabaseClient, DatabaseTransaction } from "../../client/types.js";
import type {
  ChatRunFailureInput,
  ChatRunLease,
  ChatRunTarget,
  CreateChatRunInput,
} from "./types.js";

export async function insertChatRun(trx: DatabaseTransaction, input: CreateChatRunInput) {
  return trx
    .insertInto("chat_runs")
    .values({
      id: input.chat_run_id,
      merchant_id: input.merchant_id,
      mode: input.mode,
      user_id: input.user_id,
      session_id: input.session_id,
      request_encrypted: input.request_encrypted,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}

export async function claimChatRun(db: DatabaseClient, input: ChatRunTarget) {
  return db
    .updateTable("chat_runs")
    .set({
      status: "running",
      attempts: sql<number>`attempts + 1`,
      started_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
      lease_token: randomUUID(),
      lease_expires_at: sql<Date>`statement_timestamp() + interval '5 minutes'`,
    })
    .where("id", "=", input.chat_run_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .where("attempts", "<", 3)
    .where((eb) =>
      eb.or([
        eb("status", "=", "queued"),
        eb.and([
          eb("status", "=", "running"),
          eb("lease_expires_at", "<=", sql<Date>`statement_timestamp()`),
        ]),
      ]),
    )
    .returningAll()
    .executeTakeFirst();
}

function heldRun(db: DatabaseClient, input: ChatRunLease) {
  return db
    .updateTable("chat_runs")
    .where("id", "=", input.chat_run_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .where("status", "=", "running")
    .where("lease_token", "=", input.lease_token)
    .where("lease_expires_at", ">", sql<Date>`statement_timestamp()`);
}

export async function completeChatRun(
  db: DatabaseClient,
  input: ChatRunLease & { result_encrypted: string },
) {
  const row = await heldRun(db, input)
    .set({
      status: "succeeded",
      result_encrypted: input.result_encrypted,
      completed_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
      lease_token: null,
      lease_expires_at: null,
    })
    .returning("id")
    .executeTakeFirst();
  return row !== undefined;
}

export async function recordChatRunFailure(db: DatabaseClient, input: ChatRunFailureInput) {
  const retry = sql<boolean>`${input.retry} AND attempts < 3`;
  const row = await heldRun(db, input)
    .set({
      status: sql<string>`CASE WHEN ${retry} THEN 'queued' ELSE 'failed' END`,
      started_at: sql<Date | null>`CASE WHEN ${retry} THEN NULL ELSE started_at END`,
      completed_at: sql<Date | null>`CASE WHEN ${retry} THEN NULL ELSE statement_timestamp() END`,
      failure_code: sql<string | null>`CASE WHEN ${retry} THEN NULL ELSE ${input.failure_code} END`,
      updated_at: sql<Date>`statement_timestamp()`,
      lease_token: null,
      lease_expires_at: null,
    })
    .returning("status")
    .executeTakeFirst();
  return row?.status;
}

export async function expireChatRuns(db: DatabaseClient) {
  const expired = db
    .selectFrom("chat_runs")
    .select("id")
    .where("status", "in", ["queued", "running"])
    .where((eb) =>
      eb.or([
        eb("created_at", "<", sql<Date>`statement_timestamp() - interval '1 day'`),
        eb.and([
          eb("attempts", ">=", 3),
          eb("lease_expires_at", "<=", sql<Date>`statement_timestamp()`),
        ]),
      ]),
    )
    .orderBy("created_at")
    .orderBy("id")
    .limit(100)
    .forUpdate()
    .skipLocked();
  await db
    .updateTable("chat_runs")
    .set({
      status: "failed",
      failure_code: "chat_unavailable",
      completed_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
      lease_token: null,
      lease_expires_at: null,
    })
    .where("id", "in", expired)
    .execute();
}

export async function pruneChatRuns(db: DatabaseClient) {
  const expired = db
    .selectFrom("chat_runs")
    .select("id")
    .where("status", "in", ["succeeded", "failed"])
    .where("completed_at", "<", sql<Date>`statement_timestamp() - interval '7 days'`)
    .orderBy("completed_at")
    .orderBy("id")
    .limit(100)
    .forUpdate()
    .skipLocked();
  await db.deleteFrom("chat_runs").where("id", "in", expired).execute();
}
