import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import {
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { assertBigintId, assertTechnicalCode, batchLimit } from "../shared/validation.js";
import { webhookDeliveryColumns } from "./columns.js";
import { WebhookError } from "./errors.js";
import type {
  ClaimedWebhookDelivery,
  ClaimWebhookDeliveriesInput,
  RecordDeliveryFailedInput,
  RecordDeliverySucceededInput,
  RetryWebhookDeliveryInput,
  WebhookDelivery,
} from "./types.js";
import {
  assertAttempt,
  assertResponseCode,
  assertResponseMs,
  DEFAULT_WEBHOOK_LEASE_SECONDS,
  MAX_WEBHOOK_DELIVERY_ATTEMPTS,
  retryDelaySeconds,
} from "./validation.js";

const now = sql<Date>`statement_timestamp()`;

// Fan-out, called by the outbox publisher in the transaction that marks the
// event published. One delivery per active endpoint of the SAME merchant and
// mode that subscribes to the type (or "*") and existed when the event was
// created. Re-running is harmless: (endpoint_id, event_id) is unique.
export async function enqueueWebhookDeliveries(
  trx: Transaction<Database>,
  eventId: string,
): Promise<bigint> {
  const id = normalizeLedgerUuid(eventId);
  const event = await trx
    .selectFrom("events")
    .select("merchant_id")
    .where("id", "=", id)
    .executeTakeFirst();
  if (!event) return 0n;
  // Endpoint lifecycle commands take this same lock. A disable waits for an
  // in-flight fan-out to commit, then abandons every delivery it created.
  // A fan-out that runs after disable sees the endpoint inactive.
  await lockMerchantById(trx, event.merchant_id);
  const result = await trx
    .insertInto("webhook_deliveries")
    .columns(["endpoint_id", "event_id", "status", "attempt", "next_retry_at", "created_at"])
    .expression((eb) =>
      eb
        .selectFrom("events")
        .innerJoin("webhook_endpoints", (join) =>
          join
            .onRef("webhook_endpoints.merchant_id", "=", "events.merchant_id")
            .onRef("webhook_endpoints.mode", "=", "events.mode"),
        )
        .select([
          "webhook_endpoints.id as endpoint_id",
          "events.id as event_id",
          sql<"pending">`'pending'::public.delivery_status`.as("status"),
          sql<number>`0`.as("attempt"),
          now.as("next_retry_at"),
          now.as("created_at"),
        ])
        .where("events.id", "=", id)
        .where("webhook_endpoints.active", "=", true)
        .whereRef("webhook_endpoints.created_at", "<=", "events.created_at")
        .where(
          sql<boolean>`('*' = ANY(webhook_endpoints.event_types) OR events.type = ANY(webhook_endpoints.event_types))`,
        ),
    )
    .onConflict((conflict) => conflict.columns(["endpoint_id", "event_id"]).doNothing())
    .executeTakeFirst();
  return result.numInsertedOrUpdatedRows ?? 0n;
}

// Claim in a SHORT transaction and COMMIT before any HTTP call. The claim
// increments `attempt` and pushes `next_retry_at` forward by the lease: if the
// worker dies mid-request, the delivery becomes due again when the lease ends.
// Record the outcome with the returned attempt number in a new transaction.
export async function claimDueWebhookDeliveries(
  trx: Transaction<Database>,
  input: ClaimWebhookDeliveriesInput = {},
): Promise<ClaimedWebhookDelivery[]> {
  const limit = batchLimit(input.limit, "Webhook delivery claim", 100);
  const lease = input.lease_seconds ?? DEFAULT_WEBHOOK_LEASE_SECONDS;
  if (!Number.isInteger(lease) || lease < 10 || lease > 900) {
    throw new RangeError("Webhook delivery lease must be between 10 and 900 seconds");
  }

  // A worker that died during its final attempt leaves the row pending at
  // MAX attempts; once that lease ends it can never be claimed again.
  await trx
    .updateTable("webhook_deliveries")
    .set({ status: "gave_up", next_retry_at: null, claim_token: null, last_error: "lease_expired" })
    .where("status", "=", "pending")
    .where("attempt", ">=", MAX_WEBHOOK_DELIVERY_ATTEMPTS)
    .where("next_retry_at", "<=", now)
    .execute();

  const due = await trx
    .selectFrom("webhook_deliveries")
    .innerJoin("webhook_endpoints", "webhook_endpoints.id", "webhook_deliveries.endpoint_id")
    .select("webhook_deliveries.id")
    .where("webhook_deliveries.status", "=", "pending")
    .where("webhook_deliveries.next_retry_at", "<=", now)
    .where("webhook_deliveries.attempt", "<", MAX_WEBHOOK_DELIVERY_ATTEMPTS)
    .where("webhook_endpoints.active", "=", true)
    .orderBy("webhook_deliveries.next_retry_at", "asc")
    .orderBy("webhook_deliveries.id", "asc")
    .limit(limit)
    .forUpdate("webhook_deliveries")
    .skipLocked()
    .execute();
  if (due.length === 0) return [];

  const claimed = await trx
    .updateTable("webhook_deliveries")
    .set((eb) => ({
      attempt: eb("attempt", "+", 1),
      next_retry_at: sql<Date>`statement_timestamp() + ${lease} * interval '1 second'`,
      claim_token: sql<string>`gen_random_uuid()`,
      // An open attempt has no outcome yet.
      response_code: null,
      response_ms: null,
      last_error: null,
    }))
    .where(
      "id",
      "in",
      due.map((row) => row.id),
    )
    .returning(["id", "attempt", "claim_token", "endpoint_id", "event_id"])
    .execute();

  const details = await trx
    .selectFrom("webhook_endpoints")
    .innerJoin("events", (join) =>
      join
        .onRef("events.merchant_id", "=", "webhook_endpoints.merchant_id")
        .onRef("events.mode", "=", "webhook_endpoints.mode"),
    )
    .select([
      "webhook_endpoints.id as endpoint_id",
      "webhook_endpoints.url",
      "webhook_endpoints.secret_encrypted",
      "events.id as event_id",
      "events.merchant_id",
      "events.mode",
      "events.type",
      "events.data",
      "events.created_at",
    ])
    .where("webhook_endpoints.id", "in", [...new Set(claimed.map((row) => row.endpoint_id))])
    .where("events.id", "in", [...new Set(claimed.map((row) => row.event_id))])
    .execute();
  const byPair = new Map(details.map((row) => [`${row.endpoint_id}/${row.event_id}`, row]));

  const result: ClaimedWebhookDelivery[] = [];
  for (const row of claimed.sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const detail = byPair.get(`${row.endpoint_id}/${row.event_id}`);
    // A cross-merchant/mode pair cannot be produced by enqueueWebhookDeliveries;
    // a legacy row like that is never sent.
    if (!detail || row.claim_token === null) continue;
    result.push({
      delivery_id: row.id,
      attempt: row.attempt,
      claim_token: row.claim_token,
      endpoint_id: detail.endpoint_id,
      url: detail.url,
      secret_encrypted: detail.secret_encrypted,
      event: {
        id: detail.event_id,
        merchant_id: detail.merchant_id,
        mode: detail.mode,
        type: detail.type,
        data: detail.data,
        created_at: detail.created_at,
      },
    });
  }
  return result;
}

// Returns undefined when this claim no longer owns the delivery: its outcome
// was already recorded, the lease expired and another worker re-claimed it, or
// the merchant resent it. Each claim's outcome is recorded at most once.
export async function recordWebhookDeliverySucceeded(
  trx: Transaction<Database>,
  input: RecordDeliverySucceededInput,
): Promise<WebhookDelivery | undefined> {
  assertBigintId(input.delivery_id, "Delivery ID");
  normalizeLedgerUuid(input.claim_token);
  assertAttempt(input.attempt);
  assertResponseCode(input.response_code);
  if (input.response_code < 200 || input.response_code > 299) {
    throw new RangeError("A successful delivery requires a 2xx response");
  }
  assertResponseMs(input.response_ms);
  return trx
    .updateTable("webhook_deliveries")
    .set({
      status: "succeeded",
      claim_token: null,
      next_retry_at: null,
      response_code: input.response_code,
      response_ms: input.response_ms,
      last_error: null,
    })
    .where("id", "=", input.delivery_id)
    .where("claim_token", "=", input.claim_token)
    .where("attempt", "=", input.attempt)
    .where("status", "=", "pending")
    .returning(webhookDeliveryColumns)
    .executeTakeFirst();
}

// Schedules the next attempt from WEBHOOK_RETRY_SCHEDULE_SECONDS, or gives up
// after MAX_WEBHOOK_DELIVERY_ATTEMPTS. Store a technical code only — never the
// response body, which may contain the merchant's data or secrets.
export async function recordWebhookDeliveryFailed(
  trx: Transaction<Database>,
  input: RecordDeliveryFailedInput,
): Promise<WebhookDelivery | undefined> {
  assertBigintId(input.delivery_id, "Delivery ID");
  normalizeLedgerUuid(input.claim_token);
  assertAttempt(input.attempt);
  assertTechnicalCode(input.error_code, "Delivery error code");
  if (input.response_code !== null) assertResponseCode(input.response_code);
  if (input.response_ms !== null) assertResponseMs(input.response_ms);
  const exhausted = input.attempt >= MAX_WEBHOOK_DELIVERY_ATTEMPTS;
  const delay = exhausted ? 0 : retryDelaySeconds(input.attempt, input.retry_after_seconds);
  return trx
    .updateTable("webhook_deliveries")
    .set({
      status: exhausted ? "gave_up" : "pending",
      claim_token: null,
      next_retry_at: exhausted
        ? null
        : sql<Date>`statement_timestamp() + ${delay} * interval '1 second'`,
      response_code: input.response_code,
      response_ms: input.response_ms,
      last_error: input.error_code,
    })
    .where("id", "=", input.delivery_id)
    .where("claim_token", "=", input.claim_token)
    .where("attempt", "=", input.attempt)
    .where("status", "=", "pending")
    .returning(webhookDeliveryColumns)
    .executeTakeFirst();
}

// Merchant "resend" from the dashboard: a failed or abandoned delivery of an
// active endpoint gets a fresh set of attempts, due immediately.
export async function retryWebhookDelivery(
  trx: Transaction<Database>,
  input: RetryWebhookDeliveryInput,
): Promise<WebhookDelivery> {
  const scope = normalizeLedgerScope(input);
  const actor = normalizeLedgerActor(input.actor);
  assertBigintId(input.delivery_id, "Delivery ID");
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  if (!(await lockMerchantById(trx, scope.merchant_id)))
    throw new WebhookError("merchant_not_found");

  const delivery = await trx
    .updateTable("webhook_deliveries")
    .from("webhook_endpoints")
    .set({ status: "pending", attempt: 0, next_retry_at: now, claim_token: null })
    .whereRef("webhook_endpoints.id", "=", "webhook_deliveries.endpoint_id")
    .where("webhook_deliveries.id", "=", input.delivery_id)
    .where("webhook_deliveries.status", "in", ["failed", "gave_up"])
    .where("webhook_endpoints.merchant_id", "=", scope.merchant_id)
    .where("webhook_endpoints.mode", "=", scope.mode)
    .where("webhook_endpoints.active", "=", true)
    .returning(webhookDeliveryColumns.map((column) => `webhook_deliveries.${column}` as const))
    .executeTakeFirst();
  if (!delivery) throw new WebhookError("delivery_not_retryable");

  await appendAuditLog(trx, {
    merchant_id: scope.merchant_id,
    actor,
    action: "webhook_delivery.retried",
    target: { kind: "webhook_endpoint", id: delivery.endpoint_id },
    metadata: {
      mode: scope.mode,
      delivery_id: delivery.id,
      ...(requestId === undefined ? {} : { request_id: requestId }),
    },
  });
  return delivery;
}
