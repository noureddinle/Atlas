import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { assertBigintId, pageLimit } from "../shared/validation.js";
import { paymentProviderCallbackColumns } from "./columns.js";
import type {
  CallbackBacklog,
  CallbackTarget,
  ListPaymentProviderCallbacksInput,
  PaymentProviderCallback,
  PaymentProviderCallbackPage,
} from "./types.js";

// Operations views. Callbacks are not merchant-scoped: never expose them to
// merchant APIs or assistant tools.
export async function findPaymentProviderCallbackById(
  db: Kysely<Database>,
  input: CallbackTarget,
): Promise<PaymentProviderCallback | undefined> {
  assertBigintId(input.callback_id, "Callback ID");
  return db
    .selectFrom("payment_provider_callbacks")
    .select(paymentProviderCallbackColumns)
    .where("id", "=", input.callback_id)
    .executeTakeFirst();
}

// pending: oldest first. rejected/processed: newest first.
export async function listPaymentProviderCallbacks(
  db: Kysely<Database>,
  input: ListPaymentProviderCallbacksInput,
): Promise<PaymentProviderCallbackPage> {
  const limit = pageLimit(input.limit, "Callback");
  const pending = input.state === "pending";
  let query = db
    .selectFrom("payment_provider_callbacks")
    .select(paymentProviderCallbackColumns)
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
  if (input.payment_provider_id !== undefined) {
    assertPaymentProviderId(input.payment_provider_id);
    query = query.where("payment_provider_id", "=", input.payment_provider_id);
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
export async function getPaymentProviderCallbackBacklog(
  db: Kysely<Database>,
  input: { payment_provider_id?: number } = {},
): Promise<CallbackBacklog> {
  let query = db
    .selectFrom("payment_provider_callbacks")
    .select((eb) => [
      eb.fn.countAll<bigint>().as("pending"),
      eb.fn.min("received_at").as("oldest_pending_received_at"),
    ])
    .where("processed_at", "is", null)
    .where("signature_valid", "=", true);
  if (input.payment_provider_id !== undefined) {
    assertPaymentProviderId(input.payment_provider_id);
    query = query.where("payment_provider_id", "=", input.payment_provider_id);
  }
  const row = await query.executeTakeFirstOrThrow();
  return {
    pending: BigInt(row.pending),
    oldest_pending_received_at: row.oldest_pending_received_at ?? null,
  };
}
