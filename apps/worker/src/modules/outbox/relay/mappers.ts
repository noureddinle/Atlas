import { type EventBusMessage, MerchantEventSchema, toEventBusMessage } from "@atlas/contract";
import type { OutboxEvent } from "@atlas/db";

export function toRelayMessage(event: OutboxEvent): EventBusMessage {
  return toEventBusMessage(
    MerchantEventSchema.parse({
      id: event.id,
      merchantId: event.merchant_id,
      type: event.type,
      data: event.data,
      createdAt: event.created_at.toISOString(),
      apiVersion: "v1",
    }),
  );
}
