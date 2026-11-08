import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerScope, normalizeLedgerUuid } from "../ledger/validation.js";
import { pageLimit } from "../shared/validation.js";
import { outboxEventColumns } from "./columns.js";
import { assertOutboxEventType } from "./event-types.js";
import type {
  ListOutboxEventsInput,
  OutboxBacklog,
  OutboxEvent,
  OutboxEventPage,
  OutboxEventTarget,
} from "./types.js";

export async function findOutboxEventById(
  db: Kysely<Database>,
  input: OutboxEventTarget,
): Promise<OutboxEvent | undefined> {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("events")
    .select(outboxEventColumns)
    .where("id", "=", normalizeLedgerUuid(input.event_id))
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}

// Merchant-facing event history (GET /events), newest first.
export async function listMerchantOutboxEvents(
  db: Kysely<Database>,
  input: ListOutboxEventsInput,
): Promise<OutboxEventPage> {
  const scope = normalizeLedgerScope(input);
  const limit = pageLimit(input.limit, "Event");
  let query = db
    .selectFrom("events")
    .select(outboxEventColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.type !== undefined) {
    assertOutboxEventType(input.type);
    query = query.where("type", "=", input.type);
  }
  if (input.after_event_id !== undefined) {
    query = query.where(sql<boolean>`
      (events.created_at, events.id) < (
        SELECT cursor.created_at, cursor.id FROM public.events AS cursor
        WHERE cursor.id = ${normalizeLedgerUuid(input.after_event_id)}::uuid
          AND cursor.merchant_id = ${scope.merchant_id}::uuid
          AND cursor.mode = ${scope.mode}::public.env_mode
      )
    `);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}

export async function getOutboxBacklog(db: Kysely<Database>): Promise<OutboxBacklog> {
  const row = await db
    .selectFrom("events")
    .select((eb) => [
      eb.fn.countAll<bigint>().as("unpublished"),
      eb.fn.min("created_at").as("oldest_unpublished_at"),
    ])
    .where("published_at", "is", null)
    .executeTakeFirstOrThrow();
  return {
    unpublished: BigInt(row.unpublished),
    oldest_unpublished_at: row.oldest_unpublished_at ?? null,
  };
}
