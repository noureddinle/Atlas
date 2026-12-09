import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonObject } from "../../generated/db.js";
import type { outboxEventColumns } from "./columns.js";
import type { OutboxEventType } from "./event-types.js";

type EventRow = Selectable<Database["events"]>;

export type OutboxEvent = Pick<EventRow, (typeof outboxEventColumns)[number]>;

export interface OutboxScope {
  merchant_id: string;
}

export interface OutboxEventTarget extends OutboxScope {
  event_id: string;
}

export interface AppendOutboxEventInput extends OutboxScope {
  type: OutboxEventType;
  /**
   * The public snapshot merchants receive (same shape as the API DTO).
   * Money and IDs as strings; never secrets, contact data or provider payloads.
   */
  data: JsonObject;
  source_occurred_at?: Date | null;
}

export interface ClaimOutboxEventsInput {
  limit?: number;
  older_than_seconds?: number;
}

export interface ListUnrelayedOutboxEventsInput {
  limit?: number;
}

export interface ListOutboxEventsInput extends OutboxScope {
  type?: OutboxEventType;
  limit?: number;
  after_event_id?: string;
}

export interface OutboxEventPage {
  items: OutboxEvent[];
  next_cursor: string | null;
}

export interface OutboxBacklog {
  unpublished: bigint;
  oldest_unpublished_at: Date | null;
}
