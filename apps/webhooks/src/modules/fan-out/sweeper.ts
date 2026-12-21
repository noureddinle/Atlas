import {
  claimUnpublishedOutboxEvents,
  type DatabaseClient,
  type DatabaseTransaction,
  enqueueWebhookDeliveries,
  markOutboxEventsPublished,
  withTransaction,
} from "@atlas/db";

export interface OutboxSweeperOptions {
  db: DatabaseClient;
  /** Wakes webhook delivery inside the sweep transaction. */
  enqueueDeliveries(trx: DatabaseTransaction): Promise<void>;
  /** How long the event bus has to deliver an event before the sweep takes it. */
  graceSeconds?: number;
  batchSize?: number;
}

export interface OutboxSweepResult {
  publishedCount: number;
  deliveriesCreated: bigint;
  batchFull: boolean;
}

/**
 * The safety net under the event consumer: fans out events the event bus has
 * not delivered in time (a dead-lettered message, an outage, or no bus at all).
 */
export function createOutboxSweeper({
  db,
  enqueueDeliveries,
  graceSeconds = 120,
  batchSize = 100,
}: OutboxSweeperOptions) {
  async function sweepBatch(signal?: AbortSignal): Promise<OutboxSweepResult> {
    signal?.throwIfAborted();

    return withTransaction(db, async (trx) => {
      const events = await claimUnpublishedOutboxEvents(trx, {
        limit: batchSize,
        older_than_seconds: graceSeconds,
      });

      // Every batch takes merchant locks in the same order, so batches cannot deadlock.
      events.sort((left, right) => {
        if (left.merchant_id === right.merchant_id) return 0;
        return left.merchant_id < right.merchant_id ? -1 : 1;
      });

      let deliveriesCreated = 0n;

      for (const event of events) {
        signal?.throwIfAborted();

        deliveriesCreated += await enqueueWebhookDeliveries(trx, event.id);
      }

      const published = await markOutboxEventsPublished(
        trx,
        events.map((event) => event.id),
      );

      if (published !== BigInt(events.length)) {
        throw new Error("Outbox sweep publication count mismatch");
      }

      if (deliveriesCreated > 0n) await enqueueDeliveries(trx);

      return {
        publishedCount: events.length,
        deliveriesCreated,
        batchFull: events.length === batchSize,
      };
    });
  }

  return { sweepBatch };
}

export type OutboxSweeper = ReturnType<typeof createOutboxSweeper>;
