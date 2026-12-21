import type { EventBusMessage } from "@atlas/contract";

/**
 * Publishes committed outbox events to the event bus. Delivery is at least
 * once: a message can be published more than once, and consumers
 * de-duplicate on attributes.eventId.
 */
export interface EventPublisher {
  /** Resolves once the bus has accepted the message; rejects when it has not. */
  publish(message: EventBusMessage): Promise<void>;
  /** Releases the connection. Call after the last publish has settled. */
  close(): Promise<void>;
}

/** An event bus message as a queue hands it out, before validation. */
export interface ReceivedEventMessage {
  /** The message body: EventBusMessage.data as published. */
  data: string;
  /** String attributes as delivered, unvalidated. */
  attributes: Record<string, string>;
  messageId: string;
  /** Identifies this receipt. Deleting or hiding the message needs the latest one. */
  receiptHandle: string;
  /** How many times the queue has handed the message out, this time included. */
  receiveCount: number | undefined;
}

/**
 * A queue that delivers event bus messages at least once. A received message
 * stays hidden for the queue's visibility timeout and is delivered again
 * unless it is deleted first.
 */
export interface EventQueue {
  /** How long a received message stays hidden, as configured on the queue. */
  visibilityTimeoutSeconds(signal: AbortSignal): Promise<number>;
  /** Long-polls for up to `maxMessages`. Rejects when `signal` aborts. */
  receive(options: { maxMessages: number; signal: AbortSignal }): Promise<ReceivedEventMessage[]>;
  /** Acknowledges a processed message so it is not delivered again. */
  delete(receiptHandle: string): Promise<void>;
  /** Keeps a message hidden for `seconds` from now. */
  extendVisibility(receiptHandle: string, seconds: number, signal: AbortSignal): Promise<void>;
  /** Releases the connection. Call after the last receive has settled. */
  close(): void;
}
