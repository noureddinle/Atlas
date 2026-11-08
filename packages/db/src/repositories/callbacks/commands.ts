import { randomUUID } from "node:crypto";
import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonObject } from "../../generated/db.js";
import { assertAcquirerId } from "../acquirers/validation.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { normalizeLedgerActor, normalizeLedgerUuid } from "../ledger/validation.js";
import { assertBigintId, assertTechnicalCode } from "../shared/validation.js";
import { acquirerCallbackColumns, acquirerCallbackPayloadColumns } from "./columns.js";
import { AcquirerCallbackError } from "./errors.js";
import { summarizeRejectedCallback } from "./privacy.js";
import type {
  AcquirerCallback,
  AcquirerCallbackPayload,
  ClaimAcquirerCallbacksInput,
  MarkCallbackProcessedInput,
  RecordAcquirerCallbackInput,
  RecordAcquirerCallbackResult,
  RecordCallbackFailureInput,
  RejectCallbackInput,
  RequeueCallbackInput,
} from "./types.js";
import {
  assertRecordCallbackInput,
  CALLBACK_RETRY_SCHEDULE_SECONDS,
  MAX_CALLBACK_ATTEMPTS,
  REJECTED_DEDUPE_PREFIX,
} from "./validation.js";

const now = sql<Date>`statement_timestamp()`;

// Store first, process later: the HTTP endpoint records the notification and
// commits before answering the partner. Partner retries hit the unique
// (acquirer_id, dedupe_key) and are reported as duplicates, never stored twice.
//
// Invalid signatures keep only a digest and byte count, are terminal on arrival, get a
// random dedupe key (an unauthenticated request can never occupy the key of the
// genuine notification that follows it), and never retain headers or body content.
// Rate-limit the callback route itself: this table is not a throttle.
export async function recordAcquirerCallback(
  trx: Transaction<Database>,
  input: RecordAcquirerCallbackInput,
): Promise<RecordAcquirerCallbackResult> {
  assertRecordCallbackInput(input);
  const headers: JsonObject = { ...input.headers };

  if (!input.signature_valid) {
    const callback = await trx
      .insertInto("acquirer_callbacks")
      .values({
        acquirer_id: input.acquirer_id,
        dedupe_key: `${REJECTED_DEDUPE_PREFIX}${randomUUID()}`,
        raw_body: summarizeRejectedCallback(input.raw_body),
        headers: {},
        signature_valid: false,
        received_at: now,
        processed_at: now,
        process_error: "invalid_signature",
      })
      .returning(acquirerCallbackColumns)
      .executeTakeFirstOrThrow();
    return { callback, duplicate: false, payload_matches: false };
  }

  const inserted = await trx
    .insertInto("acquirer_callbacks")
    .values({
      acquirer_id: input.acquirer_id,
      dedupe_key: input.dedupe_key,
      raw_body: input.raw_body,
      headers,
      signature_valid: true,
      received_at: now,
    })
    .onConflict((conflict) => conflict.columns(["acquirer_id", "dedupe_key"]).doNothing())
    .returning(acquirerCallbackColumns)
    .executeTakeFirst();
  if (inserted) return { callback: inserted, duplicate: false, payload_matches: true };

  const existing = await trx
    .selectFrom("acquirer_callbacks")
    .select(acquirerCallbackColumns)
    .select(sql<boolean>`raw_body = ${input.raw_body}`.as("payload_matches"))
    .where("acquirer_id", "=", input.acquirer_id)
    .where("dedupe_key", "=", input.dedupe_key)
    .executeTakeFirstOrThrow();
  const { payload_matches, ...callback } = existing;
  return { callback, duplicate: true, payload_matches };
}

// Worker loop, ONE callback per transaction (default limit 1):
//   1. claim (FOR UPDATE SKIP LOCKED; concurrent workers take other rows),
//   2. process in the same transaction (database-only: confirmPayment*, outbox),
//   3. markAcquirerCallbackProcessed or rejectAcquirerCallback, commit.
// If processing throws, roll back and call recordAcquirerCallbackFailure in a
// NEW transaction: the callback is retried with backoff and dead-lettered after
// MAX_CALLBACK_ATTEMPTS, so one failing notification never blocks the inbox.
export async function claimPendingAcquirerCallbacks(
  trx: Transaction<Database>,
  input: ClaimAcquirerCallbacksInput = {},
): Promise<AcquirerCallbackPayload[]> {
  const limit = input.limit ?? 1;
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new RangeError("Callback claim batch size must be between 1 and 20");
  }
  let query = trx
    .selectFrom("acquirer_callbacks")
    .select(acquirerCallbackPayloadColumns)
    .where("processed_at", "is", null)
    .where("signature_valid", "=", true)
    .where((eb) => eb.or([eb("next_attempt_at", "is", null), eb("next_attempt_at", "<=", now)]))
    .orderBy("id", "asc")
    .limit(limit);
  if (input.acquirer_id !== undefined) {
    assertAcquirerId(input.acquirer_id);
    query = query.where("acquirer_id", "=", input.acquirer_id);
  }
  return query.forUpdate().skipLocked().execute();
}

// Call in a NEW transaction after the processing transaction rolled back.
// Schedules the next attempt, or dead-letters the callback (processed_at set,
// process_error kept) after MAX_CALLBACK_ATTEMPTS failures.
export async function recordAcquirerCallbackFailure(
  trx: Transaction<Database>,
  input: RecordCallbackFailureInput,
): Promise<AcquirerCallback> {
  assertTechnicalCode(input.error_code, "Callback error code");
  assertBigintId(input.callback_id, "Callback ID");
  const current = await trx
    .selectFrom("acquirer_callbacks")
    .select(["id", "attempts"])
    .where("id", "=", input.callback_id)
    .where("processed_at", "is", null)
    .where("signature_valid", "=", true)
    .forUpdate()
    .executeTakeFirst();
  if (!current) throw new AcquirerCallbackError("callback_not_found");
  const attempts = current.attempts + 1;
  const deadLetter = attempts >= MAX_CALLBACK_ATTEMPTS;
  const delay = CALLBACK_RETRY_SCHEDULE_SECONDS[attempts - 1] ?? 86400;
  return trx
    .updateTable("acquirer_callbacks")
    .set({
      attempts,
      process_error: input.error_code,
      processed_at: deadLetter ? now : null,
      next_attempt_at: deadLetter
        ? null
        : sql<Date>`statement_timestamp() + ${delay} * interval '1 second'`,
    })
    .where("id", "=", current.id)
    .returning(acquirerCallbackColumns)
    .executeTakeFirstOrThrow();
}

async function lockPendingCallback(trx: Transaction<Database>, callbackId: bigint) {
  assertBigintId(callbackId, "Callback ID");
  const callback = await trx
    .selectFrom("acquirer_callbacks")
    .select(["id", "acquirer_id"])
    .where("id", "=", callbackId)
    .where("processed_at", "is", null)
    .where("signature_valid", "=", true)
    .forUpdate()
    .executeTakeFirst();
  if (!callback) throw new AcquirerCallbackError("callback_not_found");
  return callback;
}

export async function markAcquirerCallbackProcessed(
  trx: Transaction<Database>,
  input: MarkCallbackProcessedInput,
): Promise<AcquirerCallback> {
  const callback = await lockPendingCallback(trx, input.callback_id);
  const paymentId = input.payment_id == null ? null : normalizeLedgerUuid(input.payment_id);
  if (paymentId !== null) {
    const payment = await trx
      .selectFrom("payments")
      .select("id")
      .where("id", "=", paymentId)
      .where("acquirer_id", "=", callback.acquirer_id)
      .executeTakeFirst();
    if (!payment) throw new AcquirerCallbackError("payment_mismatch");
  }
  return trx
    .updateTable("acquirer_callbacks")
    .set({ processed_at: now, process_error: null, next_attempt_at: null, payment_id: paymentId })
    .where("id", "=", callback.id)
    .returning(acquirerCallbackColumns)
    .executeTakeFirstOrThrow();
}

// Dead-letter a notification that can never succeed as-is (unknown order,
// contradictory amount…). It stays visible for operators and can be requeued.
export async function rejectAcquirerCallback(
  trx: Transaction<Database>,
  input: RejectCallbackInput,
): Promise<AcquirerCallback> {
  assertTechnicalCode(input.error_code, "Callback error code");
  const callback = await lockPendingCallback(trx, input.callback_id);
  return trx
    .updateTable("acquirer_callbacks")
    .set({ processed_at: now, process_error: input.error_code, next_attempt_at: null })
    .where("id", "=", callback.id)
    .returning(acquirerCallbackColumns)
    .executeTakeFirstOrThrow();
}

// Operator action after fixing the cause of a rejection (e.g. missing routing).
// Invalid-signature rows can never be requeued.
export async function requeueAcquirerCallback(
  trx: Transaction<Database>,
  input: RequeueCallbackInput,
): Promise<AcquirerCallback> {
  assertBigintId(input.callback_id, "Callback ID");
  const actor = normalizeLedgerActor(input.actor);
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  const callback = await trx
    .updateTable("acquirer_callbacks")
    .set({ processed_at: null, process_error: null, attempts: 0, next_attempt_at: null })
    .where("id", "=", input.callback_id)
    .where("signature_valid", "=", true)
    .where("processed_at", "is not", null)
    .where("process_error", "is not", null)
    .returning(acquirerCallbackColumns)
    .executeTakeFirst();
  if (!callback) throw new AcquirerCallbackError("callback_not_found");
  await appendAuditLog(trx, {
    actor,
    action: "acquirer_callback.requeued",
    target: { kind: "acquirer", id: callback.acquirer_id },
    metadata: {
      callback_id: callback.id,
      ...(requestId === undefined ? {} : { request_id: requestId }),
    },
  });
  return callback;
}
