import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerScope, normalizeLedgerUuid } from "../ledger/validation.js";
import { assertJsonObject, batchLimit } from "../shared/validation.js";
import { outboxEventColumns } from "./columns.js";
import { assertOutboxEventType } from "./event-types.js";
import type { AppendOutboxEventInput, ClaimOutboxEventsInput, OutboxEvent } from "./types.js";

export const MAX_OUTBOX_EVENT_BYTES = 64 * 1024;

export async function appendOutboxEvent(
  trx: Transaction<Database>,
  input: AppendOutboxEventInput,
): Promise<OutboxEvent> {
  const scope = normalizeLedgerScope(input);
  assertOutboxEventType(input.type);
  assertJsonObject(input.data, "Outbox event data", MAX_OUTBOX_EVENT_BYTES);
  return trx
    .insertInto("events")
    .values({
      merchant_id: scope.merchant_id,
      type: input.type,
      data: input.data,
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
  return trx
    .selectFrom("events")
    .select(outboxEventColumns)
    .where("published_at", "is", null)
    .orderBy("created_at", "asc")
    .orderBy("id", "asc")
    .limit(limit)
    .forUpdate()
    .skipLocked()
    .execute();
}

export async function markOutboxEventsPublished(
  trx: Transaction<Database>,
  eventIds: readonly string[],
): Promise<bigint> {
  if (!Array.isArray(eventIds) || eventIds.length > 500) {
    throw new RangeError("Publish at most 500 outbox events at once");
  }
  if (eventIds.length === 0) return 0n;
  const ids = [...new Set(eventIds.map(normalizeLedgerUuid))];
  const result = await trx
    .updateTable("events")
    .set({ published_at: sql<Date>`statement_timestamp()` })
    .where("id", "in", ids)
    .where("published_at", "is", null)
    .executeTakeFirstOrThrow();
  return result.numUpdatedRows;
}

export async function listUnrelayedOutboxEvents(
  db: Kysely<Database>,
  input: ClaimOutboxEventsInput = {},
): Promise<OutboxEvent[]> {
  const limit = batchLimit(input.limit, "Outbox relay", 500);
  return db
    .selectFrom("events")
    .select(outboxEventColumns)
    .where("relayed_at", "is", null)
    .orderBy("created_at", "asc")
    .orderBy("id", "asc")
    .limit(limit)
    .execute();
}

export async function markOutboxEventsRelayed(
  db: Kysely<Database>,
  eventIds: readonly string[],
): Promise<bigint> {
  if (!Array.isArray(eventIds) || eventIds.length > 500) {
    throw new RangeError("Relay at most 500 outbox events at once");
  }
  if (eventIds.length === 0) return 0n;
  const ids = [...new Set(eventIds.map(normalizeLedgerUuid))];
  const result = await db
    .updateTable("events")
    .set({ relayed_at: sql<Date>`statement_timestamp()` })
    .where("id", "in", ids)
    .where("relayed_at", "is", null)
    .executeTakeFirstOrThrow();
  return result.numUpdatedRows;
}