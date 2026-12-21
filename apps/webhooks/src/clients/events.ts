import type { WebhooksConfig } from "@atlas/config";
import { createSqsEventQueue, type EventQueue } from "@atlas/infra";

/** Undefined without EVENT_QUEUE_URL, as in local development: the outbox sweeper fans out instead. */
export function createConfiguredEventQueue(
  config: Pick<WebhooksConfig, "EVENT_QUEUE_URL">,
): EventQueue | undefined {
  if (config.EVENT_QUEUE_URL === undefined) return undefined;

  return createSqsEventQueue({ queueUrl: config.EVENT_QUEUE_URL });
}
