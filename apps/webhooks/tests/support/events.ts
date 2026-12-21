import { type EventBusMessage, MerchantEventSchema, toEventBusMessage } from "@atlas/contract";
import type { EventQueue, ReceivedEventMessage } from "@atlas/infra";
import { type Mock, vi } from "vitest";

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

let receipts = 0;

/** A message as the SQS queue delivers it, with a unique receipt handle. */
export function received(
  message: EventBusMessage = toEventBusMessage(event),
  overrides: Partial<ReceivedEventMessage> = {},
): ReceivedEventMessage {
  receipts += 1;

  return {
    data: message.data,
    attributes: { ...message.attributes },
    messageId: `message-${receipts}`,
    receiptHandle: `receipt-${receipts}`,
    receiveCount: 1,
    ...overrides,
  };
}

export interface StubEventQueue extends EventQueue {
  visibilityTimeoutSeconds: Mock<EventQueue["visibilityTimeoutSeconds"]>;
  receive: Mock<EventQueue["receive"]>;
  delete: Mock<EventQueue["delete"]>;
  extendVisibility: Mock<EventQueue["extendVisibility"]>;
  close: Mock<EventQueue["close"]>;
}

/**
 * An in-memory queue that hands out the given batches, then long-polls until the consumer stops,
 * as SQS does when it is empty.
 */
export function stubEventQueue(
  batches: ReceivedEventMessage[][] = [],
  visibilitySeconds = 60,
): StubEventQueue {
  return {
    visibilityTimeoutSeconds: vi.fn<EventQueue["visibilityTimeoutSeconds"]>(
      async () => visibilitySeconds,
    ),
    receive: vi.fn<EventQueue["receive"]>(
      async ({ signal }) =>
        batches.shift() ??
        new Promise<ReceivedEventMessage[]>((_resolve, reject) => {
          if (signal.aborted) reject(signal.reason);
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        }),
    ),
    delete: vi.fn<EventQueue["delete"]>(async () => {}),
    extendVisibility: vi.fn<EventQueue["extendVisibility"]>(async () => {}),
    close: vi.fn<EventQueue["close"]>(),
  };
}
