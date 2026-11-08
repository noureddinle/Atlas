import { randomUUID } from "node:crypto";
import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerUuid } from "../ledger/validation.js";
import { assertJsonValue, batchLimit } from "../shared/validation.js";
import type {
  BeginIdempotentRequestInput,
  BeginIdempotentRequestResult,
  CompleteIdempotentRequestInput,
  HeldIdempotentRequest,
  PruneIdempotencyKeysInput,
} from "./types.js";
import {
  DEFAULT_IDEMPOTENCY_RETENTION_SECONDS,
  MAX_IDEMPOTENT_RESPONSE_BYTES,
  prepareBegin,
  prepareRequest,
  TRANSIENT_CLIENT_ERRORS,
} from "./validation.js";

const now = sql<Date>`statement_timestamp()`;

// Two ways to use it:
//  - Database-only endpoints: begin, do the work and complete in ONE
//    transaction. A concurrent request with the same key waits on the row and
//    then replays the committed response.
//  - Endpoints with external I/O: begin in its own short transaction and
//    commit, so the key is visibly in flight; complete or release in a later
//    transaction with the returned lock token.
// Business commands keep their own idempotency (payments, payouts, refunds):
// this layer only makes HTTP responses replayable.
export async function beginIdempotentRequest(
  trx: Transaction<Database>,
  input: BeginIdempotentRequestInput,
): Promise<BeginIdempotentRequestResult> {
  const request = prepareBegin(input);

  for (let attempt = 0; attempt < 3; attempt++) {
    const lockToken = randomUUID();
    const inserted = await trx
      .insertInto("idempotency_keys")
      .values({
        merchant_id: request.merchant_id,
        key: request.key,
        request_method: request.request_method,
        request_path: request.request_path,
        request_hash: request.request_hash,
        locked_at: now,
        lock_token: lockToken,
        created_at: now,
      })
      .onConflict((conflict) => conflict.columns(["merchant_id", "key"]).doNothing())
      .returning("key")
      .executeTakeFirst();
    if (inserted) return { state: "started", recovered: false, lock_token: lockToken };

    const row = await trx
      .selectFrom("idempotency_keys")
      .select([
        "request_method",
        "request_path",
        "request_hash",
        "response_code",
        "response_body",
        sql<boolean>`locked_at IS NOT NULL`.as("locked"),
        sql<boolean>`created_at <= statement_timestamp() - ${request.retention} * interval '1 second'`.as(
          "expired",
        ),
        sql<boolean>`(locked_at IS NOT NULL AND locked_at <= statement_timestamp() - ${request.lockTimeout} * interval '1 second')`.as(
          "stale",
        ),
      ])
      .where("merchant_id", "=", request.merchant_id)
      .where("key", "=", request.key)
      .forUpdate()
      .executeTakeFirst();
    if (!row) continue; // released or pruned in between: insert again

    // An expired key may be reused, but never while a live request holds it.
    if (row.expired && (!row.locked || row.stale)) {
      await trx
        .updateTable("idempotency_keys")
        .set({
          request_method: request.request_method,
          request_path: request.request_path,
          request_hash: request.request_hash,
          locked_at: now,
          lock_token: lockToken,
          response_code: null,
          response_body: null,
          created_at: now,
        })
        .where("merchant_id", "=", request.merchant_id)
        .where("key", "=", request.key)
        .execute();
      return { state: "started", recovered: false, lock_token: lockToken };
    }
    if (
      row.request_hash !== request.request_hash ||
      row.request_method !== request.request_method ||
      row.request_path !== request.request_path
    ) {
      return { state: "mismatch" };
    }
    if (row.response_code !== null) {
      return {
        state: "replay",
        response_code: row.response_code,
        response_body: row.response_body,
      };
    }
    if (!row.stale) return { state: "in_progress" };

    // The first request died without answering. Its business effects are
    // protected by the business command's own idempotency, so re-running the
    // request is safe. The lock is taken over with a new token (and a fresh
    // retention window): the slow original can no longer complete or release.
    await trx
      .updateTable("idempotency_keys")
      .set({ locked_at: now, lock_token: lockToken, created_at: now })
      .where("merchant_id", "=", request.merchant_id)
      .where("key", "=", request.key)
      .execute();
    return { state: "started", recovered: true, lock_token: lockToken };
  }
  return { state: "in_progress" };
}

// Store the final response. Returns false if this request no longer holds the
// key (taken over after its lock went stale, released, or already answered).
export async function completeIdempotentRequest(
  trx: Transaction<Database>,
  input: CompleteIdempotentRequestInput,
): Promise<boolean> {
  const request = prepareRequest(input);
  const lockToken = normalizeLedgerUuid(input.lock_token);
  if (
    !Number.isInteger(input.response_code) ||
    input.response_code < 200 ||
    input.response_code > 499 ||
    TRANSIENT_CLIENT_ERRORS.includes(input.response_code)
  ) {
    throw new RangeError(
      "Only 2xx and non-transient 4xx responses are replayable; release the key on 5xx/408/409/425/429",
    );
  }
  if (input.response_body !== null) {
    assertJsonValue(input.response_body, "Idempotent response body", MAX_IDEMPOTENT_RESPONSE_BYTES);
  }
  const result = await trx
    .updateTable("idempotency_keys")
    .set({
      response_code: input.response_code,
      response_body:
        input.response_body === null ? null : sql`${JSON.stringify(input.response_body)}::jsonb`,
      locked_at: null,
      lock_token: null,
    })
    .where("merchant_id", "=", request.merchant_id)
    .where("key", "=", request.key)
    .where("lock_token", "=", lockToken)
    .where("request_hash", "=", request.request_hash)
    .where("response_code", "is", null)
    .executeTakeFirstOrThrow();
  return result.numUpdatedRows === 1n;
}

// On a 5xx or a transient refusal, so the client can retry with the same key:
// forget the in-flight marker. Only the current holder can release; answered
// keys are never released.
export async function releaseIdempotentRequest(
  trx: Transaction<Database>,
  input: HeldIdempotentRequest,
): Promise<boolean> {
  const request = prepareRequest(input);
  const lockToken = normalizeLedgerUuid(input.lock_token);
  const result = await trx
    .deleteFrom("idempotency_keys")
    .where("merchant_id", "=", request.merchant_id)
    .where("key", "=", request.key)
    .where("lock_token", "=", lockToken)
    .where("request_hash", "=", request.request_hash)
    .where("response_code", "is", null)
    .executeTakeFirstOrThrow();
  return result.numDeletedRows === 1n;
}

// Scheduler: delete keys older than the retention window, in bounded batches.
// Keys still held by a live (non-stale) request are kept.
export async function pruneIdempotencyKeys(
  trx: Transaction<Database>,
  input: PruneIdempotencyKeysInput = {},
): Promise<bigint> {
  const retention = input.retention_seconds ?? DEFAULT_IDEMPOTENCY_RETENTION_SECONDS;
  if (!Number.isInteger(retention) || retention < 3600) {
    throw new RangeError("Idempotency retention must be at least 1 hour");
  }
  const limit = batchLimit(input.limit, "Idempotency prune", 5000);
  const result = await sql`
    DELETE FROM public.idempotency_keys AS target
    USING (
      SELECT merchant_id, key FROM public.idempotency_keys
      WHERE created_at < statement_timestamp() - ${retention} * interval '1 second'
        AND (locked_at IS NULL OR locked_at < statement_timestamp() - ${retention} * interval '1 second')
      ORDER BY created_at
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    ) AS expired
    WHERE target.merchant_id = expired.merchant_id AND target.key = expired.key
  `.execute(trx);
  return result.numAffectedRows ?? 0n;
}
