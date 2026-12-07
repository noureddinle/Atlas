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
  nextAfterEventId?: string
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

  async function relayBatch(
    signal?: AbortSignal,
    afterEventId?: string,
  ): Promise<OutboxRelayResult> {
    signal?.throwIfAborted();

    const events = await listUnrelayedOutboxEvents(db, {
      limit: batchSize,
      ...(afterEventId === undefined ? {} : { after_event_id: afterEventId }),
    });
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

    await markOutboxEventsRelayed(db, accepted);

    if (failures.length > 0) {
      throw new AggregateError(
        failures,
        `Event bus rejected ${failures.length} of ${messages.length} events`,
      );
    }

    const batchFull = events.length === batchSize;
    const nextAfterEventId = batchFull ? events.at(-1)?.id : undefined;

    return {
      relayed: accepted.length,
      invalidEvents,
      batchFull,
      ...(nextAfterEventId === undefined ? {} : { nextAfterEventId }),
    };
  }

  return { relayBatch };
}

export type OutboxRelayProcessor = ReturnType<typeof createOutboxRelayProcessor>;
