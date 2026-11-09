import {
  claimUnpublishedOutboxEvents,
  type DatabaseClient,
  enqueueWebhookDeliveries,
  markOutboxEventsPublished,
  withTransaction,
} from "@software/db";

export interface OutboxServiceOptions {
  db: DatabaseClient;
  batchSize?: number;
}

export function createOutboxService({
  db,
  batchSize = 100,
}: OutboxServiceOptions) {
  if (
    !Number.isSafeInteger(batchSize) ||
    batchSize < 1 ||
    batchSize > 500
  ) {
    throw new RangeError("Outbox batch size must be between 1 and 500");
  }

  async function publishBatch(signal?: AbortSignal) {
    signal?.throwIfAborted();

    return withTransaction(db, async (trx) => {
      const events = await claimUnpublishedOutboxEvents(trx, {
        limit: batchSize,
      });

      events.sort((left, right) => {
        if (left.merchant_id === right.merchant_id) return 0;
        return left.merchant_id < right.merchant_id ? -1 : 1;
      });

      let deliveriesCreated = 0n;

      for (const event of events) {
        signal?.throwIfAborted();

        deliveriesCreated += await enqueueWebhookDeliveries(
          trx,
          event.id,
        );
      }

      signal?.throwIfAborted();

      const published = await markOutboxEventsPublished(
        trx,
        events.map((event) => event.id),
      );

      if (published !== BigInt(events.length)) {
        throw new Error("Outbox batch publication count mismatch");
      }

      signal?.throwIfAborted();

      return {
        publishedCount: events.length,
        deliveriesCreated,
        batchFull: events.length === batchSize,
      };
    });
  }

  return { publishBatch };
}

export type OutboxService = ReturnType<typeof createOutboxService>;