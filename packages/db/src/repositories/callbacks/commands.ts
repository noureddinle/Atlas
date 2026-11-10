import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import {
  normalizeLedgerActor,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import {
  assertBigintId,
  assertTechnicalCode,
} from "../shared/validation.js";
import {
  paymentProviderCallbackColumns,
  paymentProviderCallbackPayloadColumns,
} from "./columns.js";
import { PaymentProviderCallbackError } from "./errors.js";
import type {
  ClaimPaymentProviderCallbacksInput,
  MarkCallbackProcessedInput,
  PaymentProviderCallback,
  PaymentProviderCallbackPayload,
  RecordCallbackFailureInput,
  RejectCallbackInput,
  RequeueCallbackInput,
} from "./types.js";
import {
  CALLBACK_RETRY_SCHEDULE_SECONDS,
  MAX_CALLBACK_ATTEMPTS,
} from "./validation.js";

const now = sql<Date>`statement_timestamp()`;

export async function claimPendingPaymentProviderCallbacks(
  trx: Transaction<Database>,
  input: ClaimPaymentProviderCallbacksInput = {},
): Promise<PaymentProviderCallbackPayload[]> {
  const limit = input.limit ?? 1;
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new RangeError("Callback claim batch size must be between 1 and 20");
  }
  let query = trx
    .selectFrom("payment_provider_callbacks")
    .select(paymentProviderCallbackPayloadColumns)
    .where("processed_at", "is", null)
    .where("signature_valid", "=", true)
    .where((eb) => eb.or([eb("next_attempt_at", "is", null), eb("next_attempt_at", "<=", now)]))
    .orderBy("id", "asc")
    .limit(limit);
  if (input.payment_provider_id !== undefined) {
    assertPaymentProviderId(input.payment_provider_id);
    query = query.where("payment_provider_id", "=", input.payment_provider_id);
  }
  return query.forUpdate().skipLocked().execute();
}

export async function recordPaymentProviderCallbackFailure(
  trx: Transaction<Database>,
  input: RecordCallbackFailureInput,
): Promise<PaymentProviderCallback> {
  assertTechnicalCode(input.error_code, "Callback error code");
  assertBigintId(input.callback_id, "Callback ID");
  const current = await trx
    .selectFrom("payment_provider_callbacks")
    .select(["id", "attempts"])
    .where("id", "=", input.callback_id)
    .where("processed_at", "is", null)
    .where("signature_valid", "=", true)
    .forUpdate()
    .executeTakeFirst();
  if (!current) throw new PaymentProviderCallbackError("callback_not_found");
  const attempts = current.attempts + 1;
  const deadLetter = attempts >= MAX_CALLBACK_ATTEMPTS;
  const delay = CALLBACK_RETRY_SCHEDULE_SECONDS[attempts - 1] ?? 86400;
  return trx
    .updateTable("payment_provider_callbacks")
    .set({
      attempts,
      process_error: input.error_code,
      processed_at: deadLetter ? now : null,
      next_attempt_at: deadLetter
        ? null
        : sql<Date>`statement_timestamp() + ${delay} * interval '1 second'`,
    })
    .where("id", "=", current.id)
    .returning(paymentProviderCallbackColumns)
    .executeTakeFirstOrThrow();
}

async function lockPendingCallback(trx: Transaction<Database>, callbackId: bigint) {
  assertBigintId(callbackId, "Callback ID");
  const callback = await trx
    .selectFrom("payment_provider_callbacks")
    .select(["id", "payment_provider_id"])
    .select(["id", "payment_provider_id", "payment_id"])
    .where("id", "=", callbackId)
    .where("processed_at", "is", null)
    .where("signature_valid", "=", true)
    .forUpdate()
    .executeTakeFirst();
  if (!callback) throw new PaymentProviderCallbackError("callback_not_found");
  return callback;
}

export async function markPaymentProviderCallbackProcessed(
  trx: Transaction<Database>,
  input: MarkCallbackProcessedInput,
): Promise<PaymentProviderCallback> {
  const callback = await lockPendingCallback(trx, input.callback_id);
  const paymentId =
    input.payment_id == null
      ? callback.payment_id
      : normalizeLedgerUuid(input.payment_id);

  if (
    callback.payment_id !== null &&
    paymentId !== callback.payment_id
  ) {
    throw new PaymentProviderCallbackError("payment_mismatch");
  }

  if (paymentId !== null) {
    const payment = await trx
      .selectFrom("payments")
      .select("id")
      .where("id", "=", paymentId)
      .where("payment_provider_id", "=", callback.payment_provider_id)
      .executeTakeFirst();
    if (!payment) throw new PaymentProviderCallbackError("payment_mismatch");
  }
  return trx
    .updateTable("payment_provider_callbacks")
    .set({ processed_at: now, process_error: null, next_attempt_at: null, payment_id: paymentId })
    .where("id", "=", callback.id)
    .returning(paymentProviderCallbackColumns)
    .executeTakeFirstOrThrow();
}

export async function rejectPaymentProviderCallback(
  trx: Transaction<Database>,
  input: RejectCallbackInput,
): Promise<PaymentProviderCallback> {
  assertTechnicalCode(input.error_code, "Callback error code");
  const callback = await lockPendingCallback(trx, input.callback_id);
  return trx
    .updateTable("payment_provider_callbacks")
    .set({ processed_at: now, process_error: input.error_code, next_attempt_at: null })
    .where("id", "=", callback.id)
    .returning(paymentProviderCallbackColumns)
    .executeTakeFirstOrThrow();
}

export async function requeuePaymentProviderCallback(
  trx: Transaction<Database>,
  input: RequeueCallbackInput,
): Promise<PaymentProviderCallback> {
  assertBigintId(input.callback_id, "Callback ID");
  const actor = normalizeLedgerActor(input.actor);
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  const callback = await trx
    .updateTable("payment_provider_callbacks")
    .set({ processed_at: null, process_error: null, attempts: 0, next_attempt_at: null })
    .where("id", "=", input.callback_id)
    .where("signature_valid", "=", true)
    .where("processed_at", "is not", null)
    .where("process_error", "is not", null)
    .where("normalized_payload", "is not", null)
    .where("payment_id", "is not", null)
    .returning(paymentProviderCallbackColumns)
    .executeTakeFirst();
  if (!callback) throw new PaymentProviderCallbackError("callback_not_found");
  await appendAuditLog(trx, {
    actor,
    action: "payment_provider_callback.requeued",
    target: { kind: "payment_provider", id: callback.payment_provider_id },
    metadata: {
      callback_id: callback.id,
      ...(requestId === undefined ? {} : { request_id: requestId }),
    },
  });
  return callback;
}
