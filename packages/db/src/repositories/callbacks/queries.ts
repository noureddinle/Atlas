import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { assertAcquirerId } from "../acquirers/validation.js";
import { assertBigintId, pageLimit } from "../shared/validation.js";
import { acquirerCallbackColumns } from "./columns.js";
import type {
  AcquirerCallback,
  AcquirerCallbackPage,
  CallbackBacklog,
  CallbackTarget,
  ListAcquirerCallbacksInput,
} from "./types.js";

// Operations views. Callbacks are not merchant-scoped: never expose them to
// merchant APIs or assistant tools.
export async function findAcquirerCallbackById(
  db: Kysely<Database>,
  input: CallbackTarget,
): Promise<AcquirerCallback | undefined> {
  assertBigintId(input.callback_id, "Callback ID");
  return db
    .selectFrom("acquirer_callbacks")
    .select(acquirerCallbackColumns)
    .where("id", "=", input.callback_id)
    .executeTakeFirst();
}

// pending: oldest first. rejected/processed: newest first.
export async function listAcquirerCallbacks(
  db: Kysely<Database>,
  input: ListAcquirerCallbacksInput,
): Promise<AcquirerCallbackPage> {
  const limit = pageLimit(input.limit, "Callback");
  const pending = input.state === "pending";
  let query = db
    .selectFrom("acquirer_callbacks")
    .select(acquirerCallbackColumns)
    .orderBy("id", pending ? "asc" : "desc")
    .limit(limit + 1);
  if (input.state === "pending") {
    query = query.where("processed_at", "is", null).where("signature_valid", "=", true);
  } else if (input.state === "rejected") {
    query = query.where("processed_at", "is not", null).where("process_error", "is not", null);
  } else if (input.state === "processed") {
    query = query.where("processed_at", "is not", null).where("process_error", "is", null);
  } else {
    throw new RangeError("Unknown callback state");
  }
  if (input.acquirer_id !== undefined) {
    assertAcquirerId(input.acquirer_id);
    query = query.where("acquirer_id", "=", input.acquirer_id);
  }
  if (input.after_callback_id !== undefined) {
    assertBigintId(input.after_callback_id, "Callback cursor");
    query = query.where("id", pending ? ">" : "<", input.after_callback_id);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}

// For alerting: a growing backlog means the worker is down or stuck.
export async function getAcquirerCallbackBacklog(
  db: Kysely<Database>,
  input: { acquirer_id?: number } = {},
): Promise<CallbackBacklog> {
  let query = db
    .selectFrom("acquirer_callbacks")
    .select((eb) => [
      eb.fn.countAll<bigint>().as("pending"),
      eb.fn.min("received_at").as("oldest_pending_received_at"),
    ])
    .where("processed_at", "is", null)
    .where("signature_valid", "=", true);
  if (input.acquirer_id !== undefined) {
    assertAcquirerId(input.acquirer_id);
    query = query.where("acquirer_id", "=", input.acquirer_id);
  }
  const row = await query.executeTakeFirstOrThrow();
  return {
    pending: BigInt(row.pending),
    oldest_pending_received_at: row.oldest_pending_received_at ?? null,
  };
}
