import type { EventBusMessage } from "@atlas/contract";
import { type DatabaseClient, listUnrelayedOutboxEvents, markOutboxEventsRelayed } from "@atlas/db";
import type { EventPublisher } from "@atlas/infra";
import { toRelayMessage } from "./mappers.js";

export interface OutboxRelayProcessorOptions {
  db: DatabaseClient;
  publisher: Pick<EventPublisher, "publish">;
  batchSize?: number;
}

export interface OutboxRelayResult {
  relayed: number;
  /** Stored events this release cannot validate. Left unrelayed, never dropped. */
  invalidEvents: { eventId: string; eventType: string }[];
  batchFull: boolean;
}

export function createOutboxRelayProcessor({
  db,
  publisher,
  batchSize = 100,
}: OutboxRelayProcessorOptions) {
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 500) {
    throw new RangeError("Outbox relay batch size must be between 1 and 500");
  }

  async function relayBatch(signal?: AbortSignal): Promise<OutboxRelayResult> {
    signal?.throwIfAborted();

    const events = await listUnrelayedOutboxEvents(db, { limit: batchSize });
    const invalidEvents: OutboxRelayResult["invalidEvents"] = [];
    const messages: EventBusMessage[] = [];

    for (const event of events) {
      try {
        messages.push(toRelayMessage(event));
      } catch {
        invalidEvents.push({ eventId: event.id, eventType: event.type });
      }
    }

    signal?.throwIfAborted();

    const results = await Promise.allSettled(messages.map((message) => publisher.publish(message)));
    const accepted = messages
      .filter((_, index) => results[index]?.status === "fulfilled")
      .map((message) => message.attributes.eventId);
    const failures = results.flatMap((result) =>
      result.status === "rejected" ? [result.reason] : [],
    );

    // No abort check here: the bus already holds these messages. Recording
    // them now saves publishing them a second time on the next run.
    await markOutboxEventsRelayed(db, accepted);

    if (failures.length > 0) {
      throw new AggregateError(
        failures,
        `Event bus rejected ${failures.length} of ${messages.length} events`,
      );
    }

    return {
      relayed: accepted.length,
      invalidEvents,
      batchFull: events.length === batchSize,
    };
  }

  return { relayBatch };
}

export type OutboxRelayProcessor = ReturnType<typeof createOutboxRelayProcessor>;
