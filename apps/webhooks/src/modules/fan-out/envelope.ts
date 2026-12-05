import { type MerchantEvent, parseEventBusMessage } from "@atlas/contract";
import { z } from "zod";

const PushEnvelopeSchema = z.object({
  message: z.object({
    data: z.base64(),
    attributes: z.record(z.string(), z.string()).default({}),
    messageId: z.string().min(1),
  }),
  subscription: z.string().min(1),
  /** Present only when the subscription has a dead-letter policy. */
  deliveryAttempt: z.number().int().positive().optional(),
});

export interface PushedEvent {
  event: MerchantEvent;
  messageId: string;
  subscription: string;
  deliveryAttempt?: number;
}

/** Undefined when the delivery is not a well-formed event bus message. */
export function decodePushEnvelope(body: unknown): PushedEvent | undefined {
  const envelope = PushEnvelopeSchema.safeParse(body);

  if (!envelope.success) return undefined;

  const { message, subscription, deliveryAttempt } = envelope.data;

  try {
    const event = parseEventBusMessage({
      data: Buffer.from(message.data, "base64").toString("utf8"),
      attributes: message.attributes,
    });

    return {
      event,
      messageId: message.messageId,
      subscription,
      ...(deliveryAttempt === undefined ? {} : { deliveryAttempt }),
    };
  } catch {
    return undefined;
  }
}
