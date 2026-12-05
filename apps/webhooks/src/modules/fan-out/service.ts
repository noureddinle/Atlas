import type { MerchantEvent } from "@atlas/contract";
import {
  type DatabaseClient,
  enqueueWebhookDeliveries,
  lockOutboxEventForPublication,
  markOutboxEventsPublished,
  withTransaction,
} from "@atlas/db";

export type FanOutOutcome =
  | { status: "published"; deliveriesCreated: bigint }
  | { status: "already_published" }
  | { status: "unknown_event" };

export interface EventFanOutServiceOptions {
  db: DatabaseClient;
}

export function createEventFanOutService({ db }: EventFanOutServiceOptions) {
  /**
   * Creates the webhook deliveries for one event, at most once. Only the ids
   * come from the message: the stored event is what merchants receive.
   */
  async function fanOut(event: Pick<MerchantEvent, "id" | "merchantId">): Promise<FanOutOutcome> {
    return withTransaction(db, async (trx): Promise<FanOutOutcome> => {
      const stored = await lockOutboxEventForPublication(trx, {
        merchant_id: event.merchantId,
        event_id: event.id,
      });

      if (!stored) return { status: "unknown_event" };

      // Pub/Sub delivers at least once, and the worker may already have fanned it out.
      if (stored.published_at !== null) return { status: "already_published" };

      const deliveriesCreated = await enqueueWebhookDeliveries(trx, stored.id);
      await markOutboxEventsPublished(trx, [stored.id]);

      return { status: "published", deliveriesCreated };
    });
  }

  return { fanOut };
}

export type EventFanOutService = ReturnType<typeof createEventFanOutService>;
