import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { EventTypeSchema, type MerchantEvent, MerchantEventSchema } from "./schemas.js";

/**
 * Attributes of every event bus message, carried beside the body. Consumers
 * de-duplicate on eventId and can filter on eventType without decoding the
 * body. Not strict: a transport may deliver attributes of its own.
 */
export const EventBusAttributesSchema = z.object({
  eventId: UuidSchema,
  eventType: EventTypeSchema,
});

export type EventBusAttributes = z.infer<typeof EventBusAttributesSchema>;

/**
 * One event on the bus. `data` is the JSON envelope merchants receive by
 * webhook; transports carry it unchanged as the message body.
 */
export interface EventBusMessage {
  data: string;
  attributes: EventBusAttributes;
}

/** `event` must come from MerchantEventSchema.parse: this does not re-validate. */
export function toEventBusMessage(event: MerchantEvent): EventBusMessage {
  return {
    data: JSON.stringify(event),
    attributes: { eventId: event.id, eventType: event.type },
  };
}

/** Validates a received message. Throws when it is malformed or inconsistent. */
export function parseEventBusMessage(message: {
  data: string;
  attributes: unknown;
}): MerchantEvent {
  const attributes = EventBusAttributesSchema.parse(message.attributes);
  const event = MerchantEventSchema.parse(JSON.parse(message.data));

  if (event.id !== attributes.eventId || event.type !== attributes.eventType) {
    throw new Error("Event bus attributes do not match the event body.");
  }

  return event;
}
