import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerScope, normalizeLedgerUuid } from "../ledger/validation.js";
import { assertJsonObject, assertValidDate, batchLimit } from "../shared/validation.js";
import { outboxEventColumns } from "./columns.js";
import { assertOutboxEventType } from "./event-types.js";
import type {
  AppendOutboxEventInput,
  ClaimOutboxEventsInput,
  OutboxEvent,
  OutboxEventTarget,
} from "./types.js";

export const MAX_OUTBOX_EVENT_BYTES = 64 * 1024;

export async function appendOutboxEvent(
  trx: Transaction<Database>,
  input: AppendOutboxEventInput,
): Promise<OutboxEvent> {
  const scope = normalizeLedgerScope(input);
  assertOutboxEventType(input.type);
  assertJsonObject(input.data, "Outbox event data", MAX_OUTBOX_EVENT_BYTES);
  const sourceTime = input.source_occurred_at ?? null;
  if (sourceTime !== null) assertValidDate(sourceTime, "Outbox source occurrence time");

  return trx
    .insertInto("events")
    .values({
      merchant_id: scope.merchant_id,
      type: input.type,
      data: input.data,
      source_occurred_at: sourceTime,
      created_at: sql<Date>`statement_timestamp()`,
    })
    .returning(outboxEventColumns)
    .executeTakeFirstOrThrow();
}

export async function claimUnpublishedOutboxEvents(
  trx: Transaction<Database>,
  input: ClaimOutboxEventsInput = {},
): Promise<OutboxEvent[]> {
  const limit = batchLimit(input.limit, "Outbox claim", 500);
  const minAge = input.older_than_seconds;
  if (minAge !== undefined && (!Number.isInteger(minAge) || minAge < 0 || minAge > 86_400)) {
    throw new RangeError("Outbox claim age must be between 0 and 86400 seconds");
  }

  let query = trx
    .selectFrom("events")
    .select(outboxEventColumns)
    .where("published_at", "is", null)
    .orderBy("created_at", "asc")
    .orderBy("id", "asc")
    .limit(limit)
    .forUpdate()
    .skipLocked();

  if (minAge !== undefined) {
    query = query.where(
      "created_at",
      "<=",
      sql<Date>`statement_timestamp() - ${minAge} * interval '1 second'`,
    );
  }

  return query.execute();
}

export async function markOutboxEventsPublished(
  trx: Transaction<Database>,
  eventIds: readonly string[],
): Promise<bigint> {
  const ids = outboxEventIds(eventIds, "Publish");
  if (ids.length === 0) return 0n;
  const result = await trx
    .updateTable("events")
    .set({ published_at: sql<Date>`statement_timestamp()` })
    .where("id", "in", ids)
    .where("published_at", "is", null)
    .executeTakeFirstOrThrow();
  return result.numUpdatedRows;
}

export async function markOutboxEventsRelayed(
  db: Kysely<Database>,
  eventIds: readonly string[],
): Promise<bigint> {
  const ids = outboxEventIds(eventIds, "Relay");
  if (ids.length === 0) return 0n;
  const result = await db
    .updateTable("events")
    .set({ relayed_at: sql<Date>`statement_timestamp()` })
    .where("id", "in", ids)
    .where("relayed_at", "is", null)
    .executeTakeFirstOrThrow();
  return result.numUpdatedRows;
}

function outboxEventIds(eventIds: readonly string[], action: string): string[] {
  if (!Array.isArray(eventIds) || eventIds.length > 500) {
    throw new RangeError(`${action} at most 500 outbox events at once`);
  }
  return [...new Set(eventIds.map(normalizeLedgerUuid))];
}

// Webhook fan-out of one event delivered by the event bus. Locks the event
// row before enqueueWebhookDeliveries takes the merchant lock: the same order
// as the batch publisher (claimUnpublishedOutboxEvents), so the two paths
// wait for each other instead of deadlocking.
export async function lockOutboxEventForPublication(
  trx: Transaction<Database>,
  input: OutboxEventTarget,
): Promise<OutboxEvent | undefined> {
  const scope = normalizeLedgerScope(input);
  return trx
    .selectFrom("events")
    .select(outboxEventColumns)
    .where("id", "=", normalizeLedgerUuid(input.event_id))
    .where("merchant_id", "=", scope.merchant_id)
    .forUpdate()
    .executeTakeFirst();
}
