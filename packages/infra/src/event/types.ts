import type { EventBusMessage } from "@atlas/contract";

/**
 * Publishes committed outbox events to the event bus. Delivery is at least
 * once: a message can be published more than once, and consumers
 * de-duplicate on attributes.eventId.
 */
export interface EventPublisher {
  /** Resolves once the bus has accepted the message; rejects when it has not. */
  publish(message: EventBusMessage): Promise<void>;
  /** Sends anything still batched, then releases the connection. */
  close(): Promise<void>;
}
