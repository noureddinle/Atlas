import { MerchantEventSchema } from "@software/contract";
import type { ClaimedWebhookDelivery } from "@software/db";

export function serializeWebhookEvent(
  event: ClaimedWebhookDelivery["event"],
): Buffer {
  const payload = MerchantEventSchema.parse({
    id: event.id,
    merchantId: event.merchant_id,
    mode: event.mode,
    type: event.type,
    data: event.data,
    createdAt: event.created_at.toISOString(),
    apiVersion: "v1",
  });

  return Buffer.from(JSON.stringify(payload), "utf8");
}