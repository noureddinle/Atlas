import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerScope, normalizeLedgerUuid } from "../ledger/validation.js";
import { assertBigintId, pageLimit } from "../shared/validation.js";
import { qualifiedWebhookDeliveryColumns, webhookEndpointColumns } from "./columns.js";
import type {
  ListWebhookDeliveriesInput,
  ListWebhookEndpointsInput,
  WebhookDelivery,
  WebhookDeliveryBacklog,
  WebhookDeliveryPage,
  WebhookEndpoint,
  WebhookEndpointPage,
  WebhookEndpointTarget,
  WebhookScope,
} from "./types.js";

export async function findWebhookEndpointById(
  db: Kysely<Database>,
  input: WebhookEndpointTarget,
): Promise<WebhookEndpoint | undefined> {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("webhook_endpoints")
    .select(webhookEndpointColumns)
    .where("id", "=", normalizeLedgerUuid(input.endpoint_id))
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}

export async function listWebhookEndpoints(
  db: Kysely<Database>,
  input: ListWebhookEndpointsInput,
): Promise<WebhookEndpointPage> {
  const scope = normalizeLedgerScope(input);
  const limit = pageLimit(input.limit, "Webhook endpoint");
  let query = db
    .selectFrom("webhook_endpoints")
    .select(webhookEndpointColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.include_inactive !== true) query = query.where("active", "=", true);
  if (input.after_endpoint_id !== undefined) {
    query = query.where(sql<boolean>`
      (webhook_endpoints.created_at, webhook_endpoints.id) < (
        SELECT cursor.created_at, cursor.id FROM public.webhook_endpoints AS cursor
        WHERE cursor.id = ${normalizeLedgerUuid(input.after_endpoint_id)}::uuid
          AND cursor.merchant_id = ${scope.merchant_id}::uuid
          AND cursor.mode = ${scope.mode}::public.env_mode
      )
    `);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}

function scopedDeliveries(db: Kysely<Database>, scope: WebhookScope) {
  return db
    .selectFrom("webhook_deliveries")
    .innerJoin("webhook_endpoints", "webhook_endpoints.id", "webhook_deliveries.endpoint_id")
    .select(qualifiedWebhookDeliveryColumns)
    .where("webhook_endpoints.merchant_id", "=", scope.merchant_id)
    .where("webhook_endpoints.mode", "=", scope.mode);
}

export async function findWebhookDeliveryById(
  db: Kysely<Database>,
  input: WebhookScope & { delivery_id: bigint },
): Promise<WebhookDelivery | undefined> {
  const scope = normalizeLedgerScope(input);
  assertBigintId(input.delivery_id, "Delivery ID");
  return scopedDeliveries(db, scope)
    .where("webhook_deliveries.id", "=", input.delivery_id)
    .executeTakeFirst();
}

// Dashboard delivery log, newest first; filter by endpoint, event or status.
export async function listWebhookDeliveries(
  db: Kysely<Database>,
  input: ListWebhookDeliveriesInput,
): Promise<WebhookDeliveryPage> {
  const scope = normalizeLedgerScope(input);
  const limit = pageLimit(input.limit, "Webhook delivery");
  let query = scopedDeliveries(db, scope)
    .orderBy("webhook_deliveries.id", "desc")
    .limit(limit + 1);
  if (input.endpoint_id !== undefined) {
    query = query.where(
      "webhook_deliveries.endpoint_id",
      "=",
      normalizeLedgerUuid(input.endpoint_id),
    );
  }
  if (input.event_id !== undefined) {
    query = query.where("webhook_deliveries.event_id", "=", normalizeLedgerUuid(input.event_id));
  }
  if (input.status !== undefined) {
    if (!["pending", "succeeded", "failed", "gave_up"].includes(input.status)) {
      throw new RangeError("Unknown webhook delivery status");
    }
    query = query.where("webhook_deliveries.status", "=", input.status);
  }
  if (input.after_delivery_id !== undefined) {
    assertBigintId(input.after_delivery_id, "Delivery cursor");
    query = query.where("webhook_deliveries.id", "<", input.after_delivery_id);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}

// For alerting on a stuck delivery worker.
export async function getWebhookDeliveryBacklog(
  db: Kysely<Database>,
): Promise<WebhookDeliveryBacklog> {
  const row = await db
    .selectFrom("webhook_deliveries")
    .select((eb) => [
      eb.fn.countAll<bigint>().as("due"),
      eb.fn.min("next_retry_at").as("oldest_due_at"),
    ])
    .where("status", "=", "pending")
    .where("next_retry_at", "<=", sql<Date>`statement_timestamp()`)
    .executeTakeFirstOrThrow();
  return { due: BigInt(row.due), oldest_due_at: row.oldest_due_at ?? null };
}
