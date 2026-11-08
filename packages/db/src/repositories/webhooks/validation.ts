import { MAX_WEBHOOK_EVENT_SUBSCRIPTIONS } from "@software/shared/events";
import { assertOutboxEventType } from "../outbox/event-types.js";
import { assertHttpsUrl } from "../shared/validation.js";
import type { WebhookEventSubscription } from "./types.js";

export const MAX_ACTIVE_WEBHOOK_ENDPOINTS = 16;

/** Delay before attempt n+1 after a failed attempt n (1m, 5m, 30m, 2h, 12h, 24h). */
export const WEBHOOK_RETRY_SCHEDULE_SECONDS = [60, 300, 1800, 7200, 43200, 86400] as const;
export const MAX_WEBHOOK_DELIVERY_ATTEMPTS = WEBHOOK_RETRY_SCHEDULE_SECONDS.length + 1;

export const DEFAULT_WEBHOOK_LEASE_SECONDS = 120;

export function assertWebhookUrl(value: string): void {
  assertHttpsUrl(value, "Webhook URL");
}

export function assertWebhookEventTypes(values: WebhookEventSubscription): void {
  if (
    !Array.isArray(values) ||
    values.length === 0 ||
    values.length > MAX_WEBHOOK_EVENT_SUBSCRIPTIONS
  ) {
    throw new RangeError(
      `Webhook event types must be a list of 1-${MAX_WEBHOOK_EVENT_SUBSCRIPTIONS} entries`,
    );
  }
  if (new Set(values).size !== values.length) {
    throw new RangeError("Webhook event types must not contain duplicates");
  }
  if (values.includes("*" as never)) {
    if (values.length !== 1) throw new RangeError('Webhook event type "*" must be used on its own');
    return;
  }
  for (const value of values) assertOutboxEventType(value);
}

export function assertWebhookSecret(value: Buffer, label = "Encrypted webhook secret"): void {
  if (!Buffer.isBuffer(value) || value.length === 0 || value.length > 4096) {
    throw new RangeError(`${label} must be a nonempty buffer of at most 4096 bytes`);
  }
}

export function assertAttempt(value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > MAX_WEBHOOK_DELIVERY_ATTEMPTS) {
    throw new RangeError(`Delivery attempt must be between 1 and ${MAX_WEBHOOK_DELIVERY_ATTEMPTS}`);
  }
}

export function assertResponseMs(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 600_000) {
    throw new RangeError("Delivery duration must be an integer between 0 and 600000 ms");
  }
}

export function assertResponseCode(value: number): void {
  if (!Number.isInteger(value) || value < 100 || value > 599) {
    throw new RangeError("HTTP response code must be between 100 and 599");
  }
}

export function retryDelaySeconds(failedAttempt: number, retryAfterSeconds?: number): number {
  const scheduled = WEBHOOK_RETRY_SCHEDULE_SECONDS[failedAttempt - 1] ?? 86400;
  if (retryAfterSeconds === undefined) return scheduled;
  if (!Number.isInteger(retryAfterSeconds) || retryAfterSeconds < 0) {
    throw new RangeError("Retry-After must be a non-negative integer number of seconds");
  }
  return Math.max(scheduled, Math.min(retryAfterSeconds, 86400));
}
