import type { MerchantEvent } from "@atlas/contract";
import {
  type DatabaseClient,
  type DatabaseTransaction,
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
  enqueueDeliveries(trx: DatabaseTransaction): Promise<void>;
}

export function createEventFanOutService({ db, enqueueDeliveries }: EventFanOutServiceOptions) {
  async function fanOut(event: Pick<MerchantEvent, "id" | "merchantId">): Promise<FanOutOutcome> {
    return withTransaction(db, async (trx): Promise<FanOutOutcome> => {
      const stored = await lockOutboxEventForPublication(trx, {
        merchant_id: event.merchantId,
        event_id: event.id,
      });

      if (!stored) return { status: "unknown_event" };

      if (stored.published_at !== null) return { status: "already_published" };

      const deliveriesCreated = await enqueueWebhookDeliveries(trx, stored.id);
      await markOutboxEventsPublished(trx, [stored.id]);

      if (deliveriesCreated > 0n) await enqueueDeliveries(trx);

      return { status: "published", deliveriesCreated };
    });
  }

  return { fanOut };
}

export type EventFanOutService = ReturnType<typeof createEventFanOutService>;
