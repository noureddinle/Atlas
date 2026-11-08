import { merchantEventTypes } from "@software/shared/events";

// Shared with HTTP schemas and webhook subscriptions.
export const outboxEventTypes = merchantEventTypes;

export type OutboxEventType = (typeof outboxEventTypes)[number];

export function isOutboxEventType(value: unknown): value is OutboxEventType {
  return typeof value === "string" && outboxEventTypes.some((type) => type === value);
}

export function assertOutboxEventType(value: string): asserts value is OutboxEventType {
  if (!isOutboxEventType(value)) throw new RangeError("Unknown outbox event type");
}
