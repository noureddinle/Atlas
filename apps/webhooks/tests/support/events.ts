import { type EventBusMessage, MerchantEventSchema, toEventBusMessage } from "@atlas/contract";

export const merchantId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const createdAt = "2026-12-01T10:00:00.000Z";

export const event = MerchantEventSchema.parse({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000001",
  merchantId,
  type: "payment.succeeded",
  data: {
    payment: {
      id: "cccccccc-cccc-4ccc-8ccc-000000000001",
      merchantId,
      walletId: merchantId,
      paymentLinkId: null,
      status: "succeeded",
      amountMinor: "2500",
      amountRefundedMinor: "0",
      currency: "MAD",
      orderRef: "order-1",
      failureCode: null,
      succeededAt: null,
      createdAt,
      updatedAt: createdAt,
      version: 1,
    },
  },
  createdAt,
  apiVersion: "v1",
});

export function pushBody(message: EventBusMessage = toEventBusMessage(event)) {
  return {
    message: {
      data: Buffer.from(message.data, "utf8").toString("base64"),
      attributes: message.attributes,
      messageId: "1234567890",
      message_id: "1234567890",
      publishTime: "2026-12-01T10:00:01.000Z",
      publish_time: "2026-12-01T10:00:01.000Z",
    },
    subscription: "projects/atlas-dev/subscriptions/atlas-dev-events-webhooks",
    deliveryAttempt: 1,
  };
}
